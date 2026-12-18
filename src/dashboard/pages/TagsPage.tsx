import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { applyTags, aiEligible, buildRenamePrompt, buildTagPrompt, callChat, parseRenameResponse, parseTagResponse } from '../../core/ai/providers';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { updateBookmarkWithRecord } from '../lib/ops';
import { ThreeState } from '../components/ThreeState';
import type { FlatBookmark, MetaMap } from '../../core/types';

interface TagPreviewRow {
  urlKey: string;
  title: string;
  tags: string[];
  checked: boolean;
}

export function TagsPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const settings = useAppStore((s) => s.settings);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [busy, setBusy] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [aliasDraft, setAliasDraft] = useState('');
  const [mergeFrom, setMergeFrom] = useState('');
  const [mergeTo, setMergeTo] = useState('');
  const [preview, setPreview] = useState<TagPreviewRow[] | null>(null);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of Object.values(meta)) {
      for (const t of entry.tags ?? []) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [meta]);

  const untagged = useMemo(
    () => index.bookmarks.filter((b) => b.urlKey && (meta[b.urlKey]?.tags?.length ?? 0) === 0),
    [index, meta],
  );

  const shown = useMemo(() => {
    if (!filterTag) return index.bookmarks.slice(0, 100);
    return index.bookmarks.filter((b) => (meta[b.urlKey]?.tags ?? []).includes(filterTag));
  }, [index, meta, filterTag]);

  const aiReady = Boolean(settings.ai.baseUrl && settings.ai.apiKey && settings.ai.model);

  const ensureAiReady = async (): Promise<boolean> => {
    if (!aiReady) {
      pushToast('先去设置页填好 AI 接口和模型名');
      return false;
    }
    const ok = (await hasHostPermission()) || (await requestHostPermission());
    if (!ok) {
      pushToast('没有拿到访问网站的权限，AI 功能用不了');
      return false;
    }
    return true;
  };

  const generateTags = async (targets: FlatBookmark[]) => {
    if (!(await ensureAiReady())) return;
    const eligible = aiEligible(targets.filter((b) => b.urlKey));
    if (eligible.length === 0) {
      pushToast('没有可以发送的书签（内网地址不会发给 AI）');
      return;
    }
    setBusy('tags');
    const rows: TagPreviewRow[] = [];
    try {
      const batchSize = 10;
      for (let i = 0; i < eligible.length; i += batchSize) {
        const batch = eligible.slice(i, i + batchSize);
        const content = await callChat(
          settings.ai,
          buildTagPrompt(batch.map((b) => ({ url: b.url, title: b.title })), settings.ai.privacy),
        );
        const parsed = parseTagResponse(content);
        for (const [idxStr, tags] of Object.entries(parsed)) {
          const b = batch[Number(idxStr) - 1];
          if (!b) continue;
          rows.push({ urlKey: b.urlKey, title: b.title || b.url, tags, checked: true });
        }
      }
      if (rows.length === 0) {
        pushToast('AI 没有返回可用标签');
        return;
      }
      setPreview(rows);
    } catch (err) {
      pushToast(`生成标签失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const applyPreview = async () => {
    if (!preview) return;
    let nextMeta: MetaMap = { ...meta };
    let applied = 0;
    for (const row of preview) {
      if (!row.checked) continue;
      nextMeta = applyTags(nextMeta, row.urlKey, row.tags);
      applied++;
    }
    await setMeta(nextMeta);
    await pushAudit({ at: Date.now(), action: 'tag', count: applied, summary: `AI 打标签 ${applied} 条` });
    setPreview(null);
    pushToast(`已为 ${applied} 个书签写入标签`);
  };

  const aiRename = async (targets: FlatBookmark[]) => {
    if (!(await ensureAiReady())) return;
    const eligible = aiEligible(targets);
    if (eligible.length === 0) {
      pushToast('没有可以发送的书签');
      return;
    }
    setBusy('rename');
    try {
      const batch = eligible.slice(0, 10);
      const content = await callChat(
        settings.ai,
        buildRenamePrompt(batch.map((b) => ({ url: b.url, title: b.title })), settings.ai.privacy),
      );
      const parsed = parseRenameResponse(content);
      const pairs = Object.entries(parsed)
        .map(([idxStr, title]) => ({ b: batch[Number(idxStr) - 1], title }))
        .filter((p): p is { b: FlatBookmark; title: string } => Boolean(p.b));
      if (pairs.length === 0) {
        pushToast('AI 没有返回可用标题');
        return;
      }
      askConfirm(`把 ${pairs.length} 条书签改成 AI 建议的标题？可在操作记录里撤销。`, () => {
        void (async () => {
          let count = 0;
          for (const { b, title } of pairs) {
            const rec = await updateBookmarkWithRecord(b, { title });
            rec.action = 'rename';
            await pushOp(rec);
            count++;
          }
          await pushAudit({ at: Date.now(), action: 'rename', count, summary: `AI 重命名 ${count} 条` });
          await reload();
          pushToast(`已重命名 ${count} 条书签`);
        })();
      });
    } catch (err) {
      pushToast(`重命名失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const renameTag = (oldName: string) => {
    const next = window.prompt('新标签名', oldName);
    if (!next || next === oldName) return;
    askConfirm(`把标签「${oldName}」改名为「${next}」？`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(oldName)) continue;
          nextMeta[key] = { ...entry, tags: [...new Set(entry.tags.map((t) => (t === oldName ? next : t)))] };
        }
        await setMeta(nextMeta);
        await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: `标签改名：${oldName} → ${next}` });
        pushToast(`标签「${oldName}」已改名为「${next}」`);
      })();
    });
  };

  const deleteTag = (name: string) => {
    askConfirm(`删除标签「${name}」？书签本身不受影响。`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(name)) continue;
          nextMeta[key] = { ...entry, tags: entry.tags.filter((t) => t !== name) };
        }
        await setMeta(nextMeta);
        if (filterTag === name) setFilterTag(null);
        await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: `删除标签「${name}」` });
        pushToast(`已删除标签「${name}」`);
      })();
    });
  };

  const mergeTags = (from: string, to: string) => {
    if (!from || !to || from === to) return;
    askConfirm(`把标签「${from}」合并到「${to}」？`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(from)) continue;
          nextMeta[key] = { ...entry, tags: [...new Set(entry.tags.map((t) => (t === from ? to : t)))] };
        }
        await setMeta(nextMeta);
        setMergeFrom('');
        setMergeTo('');
        await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: `合并标签：${from} → ${to}` });
        pushToast(`已把「${from}」合并到「${to}」`);
      })();
    });
  };

  const saveNote = async (b: FlatBookmark) => {
    const entry = meta[b.urlKey] ?? {};
    const nextMeta: MetaMap = {
      ...meta,
      [b.urlKey]: { ...entry, note: noteDraft || undefined, alias: aliasDraft || undefined },
    };
    await setMeta(nextMeta);
    setEditingId(null);
    pushToast('已保存备注');
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-1 flex items-center justify-between">
        <h1 className="text-xl font-bold">标签</h1>
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={busy !== null} onClick={() => void generateTags(untagged)}>
            {busy === 'tags' ? '生成中…' : `AI 打标签（${untagged.length} 条未打）`}
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => void aiRename(untagged.length > 0 ? untagged : index.bookmarks)}>
            {busy === 'rename' ? '重命名中…' : 'AI 重命名'}
          </button>
        </div>
      </div>
      <p className="mb-4 text-xs text-[var(--muted)]">
        标签存在本地，按规范化网址记录。AI 请求前会去掉网址里的查询参数和登录信息（可在设置里关），内网地址不会发送。
        {!aiReady && ' 还没配置 AI 接口，去设置页填一下。'}
      </p>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {preview && (
          <div className="card mb-4 p-4" style={{ borderColor: 'var(--seal)' }}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold">AI 标签预览：勾选要写入的（{preview.filter((r) => r.checked).length} / {preview.length}）</span>
              <div className="flex gap-2">
                <button className="btn" onClick={() => setPreview(null)}>
                  取消
                </button>
                <button className="btn btn-primary" onClick={() => void applyPreview()}>
                  写入选中标签
                </button>
              </div>
            </div>
            <div className="max-h-64 space-y-1 overflow-auto">
              {preview.map((row, i) => (
                <label key={`${row.urlKey}-${i}`} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-[var(--paper-2)]">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(e) => {
                      const next = [...preview];
                      next[i] = { ...row, checked: e.target.checked };
                      setPreview(next);
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
                  <span className="flex shrink-0 gap-1">
                    {row.tags.map((t) => (
                      <span key={t} className="tag-chip">
                        {t}
                      </span>
                    ))}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold">全部标签（{tagCounts.length}）</h2>
          {tagCounts.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">还没有标签。点上面的「AI 打标签」试试。</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tagCounts.map(([name, count]) => (
                <span key={name} className="tag-chip" style={{ borderColor: filterTag === name ? 'var(--seal)' : undefined }}>
                  <button onClick={() => setFilterTag(filterTag === name ? null : name)}>
                    {name} · {count}
                  </button>
                  <button className="ml-1 opacity-60 hover:opacity-100" onClick={() => renameTag(name)} title="改名">
                    ✎
                  </button>
                  <button className="opacity-60 hover:opacity-100" onClick={() => deleteTag(name)} title="删除">
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <input className="input max-w-40" placeholder="合并标签：源标签" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} />
            <input className="input max-w-40" placeholder="目标标签" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} />
            <button className="btn" onClick={() => mergeTags(mergeFrom, mergeTo)} disabled={!mergeFrom || !mergeTo}>
              合并
            </button>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">
            {filterTag ? `标签「${filterTag}」下的书签（${shown.length}）` : `书签（显示前 ${shown.length} 条）`}
          </h2>
          <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
            {shown.map((b) => {
              const entry = meta[b.urlKey] ?? {};
              const editing = editingId === b.id;
              return (
                <div key={b.id} className="px-4 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm">{entry.alias || b.title || b.url}</div>
                      <div className="truncate text-xs text-[var(--muted)]">{b.folderPath}</div>
                      {entry.note && <div className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">备注：{entry.note}</div>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {(entry.tags ?? []).map((t) => (
                        <span key={t} className="tag-chip">
                          {t}
                        </span>
                      ))}
                      <button
                        className="btn"
                        onClick={() => {
                          setEditingId(editing ? null : b.id);
                          setNoteDraft(entry.note ?? '');
                          setAliasDraft(entry.alias ?? '');
                        }}
                      >
                        备注
                      </button>
                    </div>
                  </div>
                  {editing && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input className="input max-w-48" placeholder="别名" value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} />
                      <input className="input max-w-64" placeholder="备注" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
                      <button className="btn btn-primary" onClick={() => void saveNote(b)}>
                        保存
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </ThreeState>
    </div>
  );
}
