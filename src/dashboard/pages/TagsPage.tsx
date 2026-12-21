import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, MessageSquare, Pencil, Plus, Sparkles, Tag, Wand2, X } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { tagColorClass } from '../../core/tags';
import { applyTags, aiEligible, buildRenamePrompt, buildTagPrompt, callChat, parseRenameResponse, parseTagResponse } from '../../core/ai/providers';
import { planRule } from '../../core/rules';
import { newOpId } from '../../core/undo';
import { ensureAiReady, isAiReady } from '../lib/permissions';
import { updateBookmarkWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { AiNotice } from '../components/AiNotice';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';
import { ProgressBar } from '../components/Progress';
import type { FlatBookmark, MetaMap } from '../../core/types';

interface TagPreviewRow {
  urlKey: string;
  url: string;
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
  const setSettings = useAppStore((s) => s.setSettings);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const undo = useAppStore((s) => s.undo);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [busy, setBusy] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [aliasDraft, setAliasDraft] = useState('');
  const [mergeDialog, setMergeDialog] = useState<{ from: string; to: string; name: string } | null>(null);
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [preview, setPreview] = useState<TagPreviewRow[] | null>(null);
  const [renamePreview, setRenamePreview] = useState<RenameRow[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragTag, setDragTag] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dropTagName, setDropTagName] = useState<string | null>(null);
  const [mainScrolled, setMainScrolled] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const scroller = document.querySelector('main');
    if (!scroller) return;
    const onScroll = () => setMainScrolled(scroller.scrollTop > 30);
    onScroll();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of settings.customTags ?? []) map.set(t, 0);
    for (const entry of Object.values(meta)) {
      for (const t of entry.tags ?? []) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [meta, settings.customTags]);

  // 默认只展示 3 行（列数跟随响应式断点，其中一格留给「新建标签」）：超出收进下拉
  const [tagCols, setTagCols] = useState(4);
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      setTagCols(w >= 1280 ? 4 : w >= 640 ? 3 : 2);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const visibleLimit = tagCols * 3 - 1;
  const visibleTags = tagCounts.slice(0, visibleLimit);
  const hiddenTags = tagCounts.slice(visibleLimit);

  const untagged = useMemo(
    () => index.bookmarks.filter((b) => b.urlKey && (meta[b.urlKey]?.tags?.length ?? 0) === 0),
    [index, meta],
  );

  const matching = useMemo(() => {
    if (!filterTag) return index.bookmarks;
    return index.bookmarks.filter((b) => (meta[b.urlKey]?.tags ?? []).includes(filterTag));
  }, [index, meta, filterTag]);
  const shown = matching.slice(0, 100);

  const aiReady = isAiReady(settings);
  const eligible = useMemo(() => aiEligible(untagged.filter((b) => b.urlKey)), [untagged]);

  const generateTags = async (targets: FlatBookmark[]) => {
    if (!(await ensureAiReady(settings, pushToast))) return;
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
          ),
          controller.signal,
        );
        const parsed = parseTagResponse(content);
        for (const [idxStr, tags] of Object.entries(parsed)) {
          const b = batch[Number(idxStr) - 1];
          if (!b) continue;
          rows.push({ urlKey: b.urlKey, url: b.url, title: b.title || b.url, tags, checked: true });
        }
        setProgress({ done: Math.min(list.length, i + batchSize), total: list.length });
      }
      if (controller.signal.aborted) {
        pushToast('已取消');
        return;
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
    if (!(await ensureAiReady(settings, pushToast))) return;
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
      if (controller.signal.aborted) {
        pushToast('已取消');
        return;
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

  const createTag = async () => {
    const name = newTag.trim();
    if (!name) return;
    if (tagCounts.some(([t]) => t === name)) {
      pushToast(`标签「${name}」已经存在`);
      return;
    }
    await setSettings({ ...settings, customTags: [...(settings.customTags ?? []), name] });
    setNewTag('');
    setNewTagOpen(false);
    pushToast(`已新建标签「${name}」`);
  };

  const renameTag = (oldName: string) => {
    const next = window.prompt('新的标签名', oldName)?.trim();
    if (!next || next === oldName) return;
    askConfirm(`把标签「${oldName}」改名为「${next}」？`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        const affected = [];
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(oldName)) continue;
          const beforeTags = entry.tags;
          const nextTags = [...new Set(entry.tags.map((t) => (t === oldName ? next : t)))];
          nextMeta[key] = { ...entry, tags: nextTags };
          affected.push({ before: { urlKey: key, tags: beforeTags }, after: { urlKey: key, tags: nextTags } });
        }
        await setMeta(nextMeta);
        const custom = settings.customTags ?? [];
        if (custom.includes(oldName)) {
          await setSettings({ ...settings, customTags: [...new Set(custom.map((t) => (t === oldName ? next : t)))] });
        }
        const rec = { id: newOpId(), at: Date.now(), action: 'tag' as const, summary: `标签改名：${oldName} 改为 ${next}`, affected };
        await pushOp(rec);
        if (filterTag === oldName) setFilterTag(next);
        await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
        pushToast(`标签「${oldName}」已改名为「${next}」`, { label: '撤销', run: () => void undo(rec.id) });
      })();
    });
  };

  const deleteTag = (name: string) => {
    askConfirm(`删除标签「${name}」？书签本身不受影响。`, () => {
      void (async () => {
        const nextMeta: MetaMap = { ...meta };
        const affected = [];
        for (const [key, entry] of Object.entries(nextMeta)) {
          if (!entry.tags?.includes(name)) continue;
          const beforeTags = entry.tags;
          const nextTags = entry.tags.filter((t) => t !== name);
          nextMeta[key] = { ...entry, tags: nextTags };
          affected.push({ before: { urlKey: key, tags: beforeTags }, after: { urlKey: key, tags: nextTags } });
        }
        await setMeta(nextMeta);
        const custom = settings.customTags ?? [];
        if (custom.includes(name)) await setSettings({ ...settings, customTags: custom.filter((t) => t !== name) });
        const rec = { id: newOpId(), at: Date.now(), action: 'tag' as const, summary: `删除标签「${name}」`, affected };
        await pushOp(rec);
        if (filterTag === name) setFilterTag(null);
        await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
        pushToast(`已删除标签「${name}」`, { label: '撤销', run: () => void undo(rec.id) });
      })();
    }, true);
  };

  const executeMerge = (from: string, to: string) => {
    const target = to.trim();
    if (!from || !target || from === target) return;
    void (async () => {
      const nextMeta: MetaMap = { ...meta };
      const affected = [];
      for (const [key, entry] of Object.entries(nextMeta)) {
        if (!entry.tags?.includes(from)) continue;
        const beforeTags = entry.tags;
        const nextTags = [...new Set(entry.tags.map((t) => (t === from ? target : t)))];
        nextMeta[key] = { ...entry, tags: nextTags };
        affected.push({ before: { urlKey: key, tags: beforeTags }, after: { urlKey: key, tags: nextTags } });
      }
      await setMeta(nextMeta);
      const custom = settings.customTags ?? [];
      if (custom.includes(from) || custom.includes(target)) {
        await setSettings({ ...settings, customTags: [...new Set([...custom.filter((t) => t !== from), target])] });
      }
      const rec = { id: newOpId(), at: Date.now(), action: 'tag' as const, summary: `合并标签：${from} 到 ${target}`, affected };
      await pushOp(rec);
      if (filterTag === from) setFilterTag(target);
      setMergeDialog(null);
      await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
      pushToast(`已把「${from}」合并到「${target}」`, { label: '撤销', run: () => void undo(rec.id) });
    })();
  };

  const saveNote = async (b: FlatBookmark) => {
    const entry = meta[b.urlKey] ?? {};
    await setMeta({ ...meta, [b.urlKey]: { ...entry, note: noteDraft || undefined, alias: aliasDraft || undefined } });
    setEditingId(null);
    pushToast('已保存备注');
  };

  const applyTagToBookmark = async (b: FlatBookmark, tag: string) => {
    const res = await tagBookmarksWithRecord([b], meta, tag);
    if (res.record.affected.length === 0) {
      pushToast(`已经有「${tag}」标签了`);
      return;
    }
    await setMeta(res.meta);
    await pushOp(res.record);
    await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: res.record.summary });
    pushToast(`已给「${b.title || b.url}」打标签「${tag}」`, { label: '撤销', run: () => void undo(res.record.id) });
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
            <div className="card-body space-y-1">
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
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{row.title}</span>
                    <span className="block truncate text-xs text-[var(--text-3)]">{row.url}</span>
                  </span>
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
            <div className="card-body space-y-1">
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
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-[var(--text-3)] line-through">{row.oldTitle || row.bookmark.url}</div>
                    <div className="truncate text-sm font-medium">{row.newTitle}</div>
                    <div className="truncate text-xs text-[var(--text-3)]">{row.bookmark.url}</div>
                  </div>
                </label>
              ))}
            </div>
          </section>
        )}

        <Section
          title={`全部标签 ${tagCounts.length} 个`}
          action={
            hiddenTags.length > 0 ? (
              <details
                className="relative"
                onToggle={(e) => setHiddenOpen((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="btn btn-ghost btn-sm cursor-pointer list-none">
                  {hiddenOpen ? '收起标签 ▴' : `还有 ${hiddenTags.length} 个标签 ▾`}
                </summary>
                <div className="absolute right-0 z-40 mt-1 max-h-64 w-56 overflow-auto rounded-lg border p-1 shadow-xl" style={{ background: 'var(--card)', borderColor: 'var(--border-strong)' }}>
                  {hiddenTags.map(([name, count]) => (
                      <button
                        key={name}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-[var(--sub)]"
                        style={{ color: filterTag === name ? 'var(--accent-ink)' : 'var(--text)' }}
                        onClick={(e) => {
                          setFilterTag(filterTag === name ? null : name);
                          const d = (e.currentTarget as HTMLElement).closest('details');
                          if (d) d.open = false;
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className={`tag-glyph ${tagColorClass(name)} !h-4 !w-4 !text-[9px]`} aria-hidden>
                            {name.slice(0, 1)}
                          </span>
                          <span className="truncate">{name}</span>
                        </span>
                      <span className="shrink-0 tabular-nums text-[var(--text-3)]">{count}</span>
                    </button>
                  ))}
                </div>
              </details>
            ) : undefined
          }
          className={`origin-top transition-[transform,box-shadow,border-color] duration-[400ms] ease-out ${
            mainScrolled ? 'sticky top-2 z-30 shadow-xl' : ''
          }`}
          style={
            mainScrolled
              ? { transform: 'scale(1.02)', boxShadow: '0 18px 44px rgba(0, 0, 0, 0.24)', borderColor: 'var(--accent)' }
              : { transform: 'scale(1)' }
          }
        >
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tagCols}, minmax(0, 1fr))` }}>
            {visibleTags.map(([name, count]) => {
              const active = filterTag === name;
              const isDropTarget = dropTagName === name;
              return (
                <div
                  key={name}
                  className={`tag-card group ${active ? 'tag-card-active' : ''}`}
                  style={isDropTarget ? { borderColor: 'var(--accent)', boxShadow: 'inset 0 0 0 2px var(--accent)', background: 'var(--accent-soft)' } : undefined}
                  draggable
                  onDragStart={(e) => {
                    setDragTag(name);
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-baozi-tag', name);
                    e.dataTransfer.setData('text/plain', name);
                  }}
                  onDragEnd={() => {
                    setDragTag(null);
                    setDragOverId(null);
                    setDropTagName(null);
                  }}
                  onDragOver={(e) => {
                    const types = e.dataTransfer.types;
                    if (!types.includes('application/x-baozi-tag') && !types.includes('application/x-baozi-bookmark')) return;
                    if (types.includes('application/x-baozi-tag') && dragTag === name) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (dropTagName !== name) setDropTagName(name);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setDropTagName((prev) => (prev === name ? null : prev));
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const tag = e.dataTransfer.getData('application/x-baozi-tag');
                    const bmId = e.dataTransfer.getData('application/x-baozi-bookmark');
                    setDropTagName(null);
                    setDragTag(null);
                    if (tag && tag !== name) {
                      setMergeDialog({ from: tag, to: name, name });
                    } else if (bmId) {
                      const bm = index.bookmarksById.get(bmId);
                      if (bm) void applyTagToBookmark(bm, name);
                    }
                  }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    className="flex min-w-0 flex-1 cursor-grab items-center gap-2.5 text-left"
                    aria-pressed={active}
                    onClick={() => setFilterTag(active ? null : name)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setFilterTag(active ? null : name);
                      }
                    }}
                  >
                    <span className={`tag-glyph ${tagColorClass(name)}`} aria-hidden>
                      {name.slice(0, 1)}
                    </span>
                    <span className="truncate text-[13px] font-medium">{name}</span>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums text-[var(--text-3)] transition-opacity group-hover:opacity-0 group-focus-within:opacity-0"
                    style={{ background: 'var(--sub)' }}
                  >
                    {count}
                  </span>
                  <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      draggable={false}
                      className="icon-btn !h-6 !w-6"
                      onClick={() => renameTag(name)}
                      aria-label={`重命名标签 ${name}`}
                    >
                      <Pencil size={12} aria-hidden />
                    </button>
                    <button
                      type="button"
                      draggable={false}
                      className="icon-btn !h-6 !w-6 hover:!text-[var(--danger)]"
                      onClick={() => deleteTag(name)}
                      aria-label={`删除标签 ${name}`}
                    >
                      <X size={12} aria-hidden />
                    </button>
                  </span>
                </div>
              );
            })}
            <button
              type="button"
              className="tag-add-card"
              onClick={() => {
                setNewTag('');
                setNewTagOpen(true);
              }}
              aria-label="新建标签"
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              <span className="text-[13px]">新建标签</span>
            </button>
          </div>

          {filterTag && (
            <div className="mt-3 flex items-center gap-2 text-xs text-[var(--text-3)]">
              <span>正在只看「{filterTag}」</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilterTag(null)}>
                查看全部
              </button>
            </div>
          )}
        </Section>

        <Section
          title={filterTag ? `标签「${filterTag}」下的书签 ${matching.length} 条` : `全部书签（${matching.length} 条）`}
          action={
            filterTag ? (
              <button type="button" className="btn btn-sm" onClick={() => setFilterTag(null)}>
                清除筛选
              </button>
            ) : undefined
          }
        >
          {matching.length === 0 ? (
            <EmptyState icon={Tag} title={filterTag ? '这个标签下还没有书签' : '还没有书签'} />
          ) : (
            <div className="panel">
              {shown.map((b) => {
                const entry = meta[b.urlKey] ?? {};
                const editing = editingId === b.id;
                return (
                  <div
                    key={b.id}
                    draggable={!editing}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'copy';
                      e.dataTransfer.setData('application/x-baozi-bookmark', b.id);
                    }}
                    className={`group px-4 py-3 transition-colors last:border-0 hover:bg-[var(--card)] ${dragTag ? 'cursor-copy' : ''} ${!editing ? 'cursor-grab' : ''}`}
                    style={{
                      borderBottom: '1px solid var(--border)',
                      boxShadow: dragOverId === b.id ? 'inset 0 0 0 2px var(--accent)' : undefined,
                      background: dragOverId === b.id ? 'var(--accent-soft)' : undefined,
                    }}
                    onDragOver={(e) => {
                      if (!dragTag && !e.dataTransfer.types.includes('application/x-baozi-tag')) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      if (dragOverId !== b.id) setDragOverId(b.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        setDragOverId((prev) => (prev === b.id ? null : prev));
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const tag = e.dataTransfer.getData('application/x-baozi-tag') || e.dataTransfer.getData('text/plain');
                      setDragOverId(null);
                      setDragTag(null);
                      if (tag) void applyTagToBookmark(b, tag);
                    }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <a
                          href={b.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-sm font-medium hover:text-[var(--accent-ink)] hover:underline"
                          draggable={false}
                        >
                          {entry.alias || b.title || b.url}
                        </a>
                        <div className="truncate text-xs text-[var(--text-3)]" title={b.url}>
                          {b.url}
                        </div>
                        <div className="mt-0.5 truncate text-xs text-[var(--text-3)]">{b.folderPath || '根目录'}</div>
                        {entry.note && <div className="mt-1 truncate text-xs text-[var(--text-2)]">备注：{entry.note}</div>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {(entry.tags ?? []).map((t) => (
                          <span key={t} className={`tag-chip ${tagColorClass(t)}`}>
                            {t}
                          </span>
                        ))}
                        <button
                          type="button"
                          className="icon-btn opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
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
              {matching.length > shown.length && (
                <div
                  className="px-4 py-3 text-xs text-[var(--text-3)]"
                  style={{ borderTop: '1px solid var(--border)' }}
                >
                  仅显示前 {shown.length} 条，共 {matching.length} 条；到「全部书签」页可按标签筛选查看更多。
                </div>
              )}
            </div>
          )}
        </Section>
      </ThreeState>

      <Dialog open={newTagOpen} onClose={() => setNewTagOpen(false)} label="新建标签">
        <div className="space-y-4 p-6">
          <h2 className="text-base font-bold">新建标签</h2>
          <input
            className="input"
            placeholder="标签名称"
            value={newTag}
            autoFocus
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void createTag();
            }}
          />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn" onClick={() => setNewTagOpen(false)}>
              取消
            </button>
            <button type="button" className="btn btn-primary" disabled={!newTag.trim()} onClick={() => void createTag()}>
              创建
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog open={mergeDialog !== null} onClose={() => setMergeDialog(null)} label="合并标签">
        {mergeDialog && (
          <div className="space-y-4 p-6">
            <h2 className="text-base font-bold">合并标签</h2>
            <p className="text-sm text-[var(--text-2)]">
              把「{mergeDialog.from}」合并到「{mergeDialog.to}」
            </p>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">合并后的标签名称</span>
              <input
                className="input"
                value={mergeDialog.name}
                autoFocus
                onChange={(e) => setMergeDialog({ ...mergeDialog, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && mergeDialog.name.trim()) executeMerge(mergeDialog.from, mergeDialog.name);
                }}
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn" onClick={() => setMergeDialog(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!mergeDialog.name.trim()}
                onClick={() => executeMerge(mergeDialog.from, mergeDialog.name)}
              >
                合并
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
