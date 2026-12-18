import { useMemo, useRef, useState } from 'react';
import { Lock, MessageSquare, Pencil, Sparkles, Tag, Wand2, X } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { tagColorClass } from '../../core/tags';
import { applyTags, aiEligible, buildRenamePrompt, buildTagPrompt, callChat, parseRenameResponse, parseTagResponse } from '../../core/ai/providers';
import { planRule } from '../../core/rules';
import { hasHostPermission, requestHostPermission } from '../lib/permissions';
import { updateBookmarkWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { AiNotice } from '../components/AiNotice';
import { EmptyState } from '../components/EmptyState';
import { ProgressBar } from '../components/Progress';
import type { FlatBookmark, MetaMap } from '../../core/types';

interface TagPreviewRow {
  urlKey: string;
  title: string;
  tags: string[];
  checked: boolean;
}

interface RenameRow {
  bookmark: FlatBookmark;
  oldTitle: string;
  newTitle: string;
  checked: boolean;
}

export function TagsPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const rules = useAppStore((s) => s.rules);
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
  const [showMerge, setShowMerge] = useState(false);
  const [preview, setPreview] = useState<TagPreviewRow[] | null>(null);
  const [renamePreview, setRenamePreview] = useState<RenameRow[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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
  const eligible = useMemo(() => aiEligible(untagged.filter((b) => b.urlKey)), [untagged]);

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
    const list = aiEligible(targets.filter((b) => b.urlKey));
    if (list.length === 0) {
      pushToast('没有可以发送的书签（内网地址不会发给 AI）');
      return;
    }
    setBusy('tags');
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: list.length });
    const rows: TagPreviewRow[] = [];
    try {
      const batchSize = 10;
      for (let i = 0; i < list.length; i += batchSize) {
        if (controller.signal.aborted) break;
        const batch = list.slice(i, i + batchSize);
        const content = await callChat(
          settings.ai,
          buildTagPrompt(
            batch.map((b) => ({ url: b.url, title: b.title })),
            settings.ai.privacy,
            settings.ai.categories,
          ),
          controller.signal,
        );
        const parsed = parseTagResponse(content);
        for (const [idxStr, tags] of Object.entries(parsed)) {
          const b = batch[Number(idxStr) - 1];
          if (!b) continue;
          rows.push({ urlKey: b.urlKey, title: b.title || b.url, tags, checked: true });
        }
        setProgress({ done: Math.min(list.length, i + batchSize), total: list.length });
      }
      if (rows.length === 0) {
        pushToast('AI 没有返回可用标签');
        return;
      }
      setPreview(rows);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') pushToast('已取消生成');
      else pushToast(`生成标签失败：${e.message ?? String(err)}`);
    } finally {
      abortRef.current = null;
      setProgress(null);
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
    const list = aiEligible(targets);
    if (list.length === 0) {
      pushToast('没有可以发送的书签');
      return;
    }
    setBusy('rename');
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: list.length });
    try {
      const rows: RenameRow[] = [];
      for (let i = 0; i < list.length; i += 10) {
        if (controller.signal.aborted) break;
        const batch = list.slice(i, i + 10);
        const content = await callChat(
          settings.ai,
          buildRenamePrompt(batch.map((b) => ({ url: b.url, title: b.title })), settings.ai.privacy),
          controller.signal,
        );
        const parsed = parseRenameResponse(content);
        for (const [idxStr, newTitle] of Object.entries(parsed)) {
          const b = batch[Number(idxStr) - 1];
          if (b) rows.push({ bookmark: b, oldTitle: b.title, newTitle, checked: true });
        }
        setProgress({ done: Math.min(list.length, i + 10), total: list.length });
      }
      if (rows.length === 0) {
        pushToast('AI 没有返回可用标题');
        return;
      }
      setRenamePreview(rows);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') pushToast('已取消');
      else pushToast(`重命名失败：${e.message ?? String(err)}`);
    } finally {
      abortRef.current = null;
      setProgress(null);
      setBusy(null);
    }
  };

  const applyRenamePreview = () => {
    if (!renamePreview) return;
    const selected = renamePreview.filter((r) => r.checked);
    askConfirm(`把 ${selected.length} 条书签改成 AI 建议的标题？可以在操作记录里撤销。`, () => {
      void (async () => {
        let count = 0;
        for (const row of selected) {
          const rec = await updateBookmarkWithRecord(row.bookmark, { title: row.newTitle });
          rec.action = 'rename';
          await pushOp(rec);
          count++;
        }
        await pushAudit({ at: Date.now(), action: 'rename', count, summary: `AI 重命名 ${count} 条` });
        await reload();
        setRenamePreview(null);
        pushToast(`已重命名 ${count} 条书签`);
      })();
    });
  };

  const applyLocalRules = async () => {
    const tagRules = rules.filter((r) => r.action.tag);
    const planned = tagRules
      .map((rule) => ({ rule, targets: planRule(rule, index).map((p) => p.bookmark) }))
      .filter((x) => x.targets.length > 0);
    if (planned.length === 0) {
      pushToast('还没有带「贴标签」动作的规则');
      return;
    }
    let nextMeta = { ...meta };
    let tagged = 0;
    for (const { rule, targets } of planned) {
      const res = await tagBookmarksWithRecord(targets, nextMeta, rule.action.tag!);
      nextMeta = res.meta;
      await pushOp(res.record);
      tagged += res.record.affected.length;
    }
    await setMeta(nextMeta);
    await pushAudit({ at: Date.now(), action: 'tag', count: tagged, summary: `按规则打标签 ${tagged} 条` });
    pushToast(`已按规则打标签 ${tagged} 条`);
  };

  const renameTag = (oldName: string) => {
    const next = window.prompt('新的标签名', oldName);
    if (!next || next === oldName) return;
    askConfirm(`把标签「${oldName}」改名为「${next}」？`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(oldName)) continue;
          nextMeta[key] = { ...entry, tags: [...new Set(entry.tags.map((t) => (t === oldName ? next : t)))] };
        }
        await setMeta(nextMeta);
        await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: `标签改名：${oldName} 改为 ${next}` });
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
    }, true);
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
        await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: `合并标签：${from} 到 ${to}` });
        pushToast(`已把「${from}」合并到「${to}」`);
      })();
    });
  };

  const saveNote = async (b: FlatBookmark) => {
    const entry = meta[b.urlKey] ?? {};
    await setMeta({ ...meta, [b.urlKey]: { ...entry, note: noteDraft || undefined, alias: aliasDraft || undefined } });
    setEditingId(null);
    pushToast('已保存备注');
  };

  return (
    <div className="page">
      <PageHeader title="标签" subtitle="给书签贴标签，按标签快速找到">
        <button
          type="button"
          className={`btn ${aiReady ? 'btn-primary' : 'btn'}`}
          disabled={busy !== null || !aiReady || untagged.length === 0}
          title={aiReady ? undefined : '需先配置 AI 助手'}
          onClick={() => void generateTags(eligible)}
        >
          {aiReady ? <Sparkles size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
          {busy === 'tags' ? '生成中…' : `AI 打标签（${untagged.length} 条未打）`}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy !== null || !aiReady || eligible.length === 0}
          title={aiReady ? undefined : '需先配置 AI 助手'}
          onClick={() => void generateTags(eligible.slice(0, 10))}
        >
          先试 10 条
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy !== null || !aiReady}
          title={aiReady ? undefined : '需先配置 AI 助手'}
          onClick={() => void aiRename(untagged.length > 0 ? untagged : index.bookmarks)}
        >
          {busy === 'rename' ? '重命名中…' : 'AI 改标题'}
        </button>
        <button type="button" className="btn" disabled={rules.filter((r) => r.action.tag).length === 0} onClick={() => void applyLocalRules()}>
          <Wand2 size={14} aria-hidden />
          按规则打标签
        </button>
      </PageHeader>

      {progress && (
        <div className="card">
          <div className="card-body">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-3)]">
              <span>AI 生成中 {progress.done} / {progress.total}</span>
              <button type="button" className="btn btn-sm" onClick={() => abortRef.current?.abort()}>
                取消
              </button>
            </div>
            <ProgressBar percent={Math.round((progress.done / progress.total) * 100)} />
          </div>
        </div>
      )}

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />

        {preview && (
          <section className="card card-sub">
            <div className="card-head">
              <div>
                <h2 className="text-sm font-semibold">AI 标签预览</h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">勾选要写入的标签，已选 {preview.filter((r) => r.checked).length} / {preview.length}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm" onClick={() => setPreview(null)}>
                  取消
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void applyPreview()}>
                  写入选中标签
                </button>
              </div>
            </div>
            <div className="card-body max-h-64 space-y-1 overflow-auto">
              {preview.map((row, i) => (
                <label key={`${row.urlKey}-${i}`} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-[var(--sub)]">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(e) => {
                      const next = [...preview];
                      next[i] = { ...row, checked: e.target.checked };
                      setPreview(next);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{row.title}</span>
                  <span className="flex shrink-0 gap-1">
                    {row.tags.map((t) => (
                      <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                        {t}
                      </span>
                    ))}
                  </span>
                </label>
              ))}
            </div>
          </section>
        )}

        {renamePreview && (
          <section className="card card-sub">
            <div className="card-head">
              <div>
                <h2 className="text-sm font-semibold">AI 改标题对比</h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">已选 {renamePreview.filter((r) => r.checked).length} / {renamePreview.length}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm" onClick={() => setRenamePreview(null)}>
                  取消
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={applyRenamePreview}>
                  应用选中标题
                </button>
              </div>
            </div>
            <div className="card-body max-h-64 space-y-1 overflow-auto">
              {renamePreview.map((row, i) => (
                <label key={row.bookmark.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-[var(--sub)]">
                  <input
                    type="checkbox"
                    checked={row.checked}
                    onChange={(e) => {
                      const next = [...renamePreview];
                      next[i] = { ...row, checked: e.target.checked };
                      setRenamePreview(next);
                    }}
                    className="accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-3)] line-through">{row.oldTitle || row.bookmark.url}</span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.newTitle}</span>
                </label>
              ))}
            </div>
          </section>
        )}

        <Section title={`全部标签 ${tagCounts.length} 个`}>
          {tagCounts.length === 0 ? (
            <EmptyState icon={Tag} title="还没有标签" />
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {tagCounts.map(([name, count]) => (
                  <span key={name} className={`tag-chip ${tagColorClass(name)}`} style={{ borderColor: filterTag === name ? 'var(--accent)' : undefined }}>
                    <button type="button" onClick={() => setFilterTag(filterTag === name ? null : name)}>
                      {name} ({count})
                    </button>
                    <button type="button" className="icon-btn !h-5 !w-5" onClick={() => renameTag(name)} aria-label={`重命名标签 ${name}`}>
                      <Pencil size={12} aria-hidden />
                    </button>
                    <button type="button" className="icon-btn !h-5 !w-5" onClick={() => deleteTag(name)} aria-label={`删除标签 ${name}`}>
                      <X size={12} aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-3">
                <button type="button" className="btn btn-sm" onClick={() => setShowMerge(!showMerge)}>
                  {showMerge ? '收起合并' : '合并标签'}
                </button>
                {showMerge && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input className="input max-w-40" placeholder="要合并的标签" value={mergeFrom} onChange={(e) => setMergeFrom(e.target.value)} />
                    <input className="input max-w-40" placeholder="合并到" value={mergeTo} onChange={(e) => setMergeTo(e.target.value)} />
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => mergeTags(mergeFrom, mergeTo)} disabled={!mergeFrom || !mergeTo}>
                      合并
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          {settings.ai.categories.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-3)]">
              <span>预设分类：</span>
              {settings.ai.categories.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="tag-chip hover:bg-[var(--sub)]"
                  onClick={() => setFilterTag(filterTag === c ? null : c)}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </Section>

        <Section title={filterTag ? `标签「${filterTag}」下的书签 ${shown.length} 条` : `书签（显示前 ${shown.length} 条）`}>
          {shown.length === 0 ? (
            <EmptyState icon={Tag} title={filterTag ? '这个标签下还没有书签' : '还没有书签'} />
          ) : (
            <div className="panel">
              {shown.map((b) => {
                const entry = meta[b.urlKey] ?? {};
                const editing = editingId === b.id;
                return (
                  <div key={b.id} className="group px-4 py-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{entry.alias || b.title || b.url}</div>
                        <div className="truncate text-xs text-[var(--text-3)]">{b.folderPath}</div>
                        {entry.note && <div className="mt-0.5 truncate text-xs text-[var(--text-2)]">备注：{entry.note}</div>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {(entry.tags ?? []).map((t) => (
                          <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                            {t}
                          </span>
                        ))}
                        <button
                          type="button"
                          className="icon-btn opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label="编辑备注"
                          onClick={() => {
                            setEditingId(editing ? null : b.id);
                            setNoteDraft(entry.note ?? '');
                            setAliasDraft(entry.alias ?? '');
                          }}
                        >
                          <MessageSquare size={14} strokeWidth={1.75} aria-hidden />
                        </button>
                      </div>
                    </div>
                    {editing && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input className="input max-w-48" placeholder="别名" value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} />
                        <input className="input max-w-64" placeholder="备注" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveNote(b)}>
                          保存
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </ThreeState>

    </div>
  );
}
