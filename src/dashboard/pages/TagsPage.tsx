import { t } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Merge, MessageSquare, Pencil, Plus, Sparkles, Tag, Wand2, X } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { mergeTags, tagColorClass } from '../../core/tags';
import { nextEditedChanges } from '../../core/edited';
import { aiEligible, buildRenamePrompt, buildTagPrompt, callChat, parseRenameResponse, parseTagResponse } from '../../core/ai/providers';
import { planRule } from '../../core/rules';
import { newOpId, type AffectedItem } from '../../core/undo';
import { ensureAiReady, isAiReady } from '../lib/permissions';
import { updateBookmarkWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { undoAll } from '../lib/undo-many';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { AiNotice } from '../components/AiNotice';
import { EmptyState } from '../components/EmptyState';
import { Dialog } from '../components/Dialog';
import { ProgressBar } from '../components/Progress';
import { BatchProgress } from '../components/BatchProgress';
import { reportBatchFailures, runBatch } from '../lib/batch';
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

function rewriteTagEntries(meta: MetaMap, from: string, to: string | null): { nextMeta: MetaMap; affected: AffectedItem[] } {
  const nextMeta: MetaMap = { ...meta };
  const affected: AffectedItem[] = [];
  for (const [key, entry] of Object.entries(nextMeta)) {
    if (!entry.tags?.includes(from)) continue;
    const beforeTags = entry.tags;
    const nextTags =
      to === null
        ? beforeTags.filter((t) => t !== from)
        : [...new Set(beforeTags.map((t) => (t === from ? to : t)))];
    nextMeta[key] = { ...entry, tags: nextTags };
    affected.push({ before: { urlKey: key, tags: beforeTags }, after: { urlKey: key, tags: nextTags } });
  }
  return { nextMeta, affected };
}

export function TagsPage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const rules = useAppStore((s) => s.rules);
  const settings = useAppStore((s) => s.settings);
  const setMeta = useAppStore((s) => s.setMeta);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const updateMeta = useAppStore((s) => s.updateMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const undo = useAppStore((s) => s.undo);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const focus = useUiStore((s) => s.focus);
  const setFocus = useUiStore((s) => s.setFocus);
  const [busy, setBusy] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [aliasDraft, setAliasDraft] = useState('');
  const [mergeDialog, setMergeDialog] = useState<{ from: string; to: string; name: string } | null>(null);
  const [renameDialog, setRenameDialog] = useState<{ from: string; name: string } | null>(null);
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [tagExpanded, setTagExpanded] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [preview, setPreview] = useState<TagPreviewRow[] | null>(null);
  const [renamePreview, setRenamePreview] = useState<RenameRow[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [batch, setBatch] = useState<{ label: string; done: number; total: number; controller: AbortController } | null>(null);
  const [tagMissing, setTagMissing] = useState<FlatBookmark[]>([]);
  useNavProgress('tags', progress ?? (batch ? { done: batch.done, total: batch.total } : busy ? 'busy' : null));
  const [dragTag, setDragTag] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dropTagName, setDropTagName] = useState<string | null>(null);
  const [mainScrolled, setMainScrolled] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const scroller = document.querySelector('main');
    if (!scroller) return;
    const onScroll = () => setMainScrolled(scroller.scrollTop > 30);
    onScroll();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!focus || focus.kind !== 'tag') return;
    setFilterTag(null);
    requestAnimationFrame(() => {
      document.getElementById('tags-all')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    setFocus(null);
  }, [focus, setFocus]);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of settings.customTags ?? []) map.set(t, 0);
    for (const entry of Object.values(meta)) {
      for (const t of entry.tags ?? []) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [meta, settings.customTags]);

  // 默认只展示 3 行（列数跟随容器宽度，其中一格留给「新建标签」）：其余折叠，用同款卡片展开
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [tagCols, setTagCols] = useState(4);
  useEffect(() => {
    const measure = () => {
      const el = gridRef.current;
      const w = el && el.clientWidth > 0 ? el.clientWidth : window.innerWidth - 48;
      setTagCols(w >= 900 ? 4 : w >= 560 ? 3 : 2);
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && gridRef.current) ro.observe(gridRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
    };
  }, []);
  // 3 行内：末尾两格分别留给「新建标签」和「还有 N 个」折叠卡
  const visibleLimit = tagCols * 3 - 2;
  const mustCollapse = tagCounts.length > visibleLimit;
  const visibleTags = mustCollapse && !tagExpanded ? tagCounts.slice(0, visibleLimit) : tagCounts;
  const hiddenCount = Math.max(0, tagCounts.length - visibleLimit);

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
  const { eligible, ineligibleUntagged } = useMemo(() => {
    const unique = [...new Map(untagged.filter((b) => b.urlKey).map((b) => [b.urlKey, b])).values()];
    const ok = aiEligible(unique);
    return { eligible: ok, ineligibleUntagged: unique.length - ok.length };
  }, [untagged]);

  const generateTags = async (targets: FlatBookmark[], appendToPreview = false) => {
    setBusy('tags');
    if (!(await ensureAiReady(settings, (msg) => mountedRef.current && pushToast(msg)))) {
      setBusy(null);
      return;
    }
    if (!mountedRef.current) return;
    const uniqueTargets = [...new Map(targets.filter((b) => b.urlKey).map((b) => [b.urlKey, b])).values()];
    const list = aiEligible(uniqueTargets);
    const skipped = uniqueTargets.length - list.length;
    if (skipped > 0) {
      pushToast(t('有 {v0} 条未打标签的书签不会发给 AI（内网地址/含账号密码）', { v0: skipped }));
    }
    if (list.length === 0) {
      setBusy(null);
      if (skipped === 0) pushToast(t('没有可以发送的书签（内网地址不会发给 AI）'));
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: list.length });
    const rows: TagPreviewRow[] = appendToPreview && preview ? [...preview] : [];
    const beforeCovered = new Set(rows.map((r) => r.urlKey));
    const rowIndex = new Map(rows.map((r, i) => [r.urlKey, i]));
    let lastError: unknown = null;
    try {
      const batchSize = 10;
      for (let i = 0; i < list.length; i += batchSize) {
        if (!mountedRef.current || controller.signal.aborted) break;
        const batch = list.slice(i, i + batchSize);
        const prompt = buildTagPrompt(
          batch.map((b) => ({ url: b.url, title: b.title })),
          settings.ai.privacy,
        );
        let content: string | null = null;
        for (let attempt = 0; attempt < 2 && content === null; attempt++) {
          if (!mountedRef.current || controller.signal.aborted) break;
          try {
            content = await callChat(settings.ai, prompt, controller.signal);
          } catch (err) {
            lastError = err;
            const name = (err as { name?: string }).name;
            if (name === 'AbortError' || controller.signal.aborted) break;
            if (attempt === 0 && mountedRef.current) {
              await new Promise((resolve) => setTimeout(resolve, 1200));
            }
          }
        }
        if (!mountedRef.current || controller.signal.aborted) break;
        if (content !== null) {
          const parsed = parseTagResponse(content);
          batch.forEach((b, idx) => {
            const tags = parsed[idx + 1];
            if (!tags || tags.length === 0) return;
            const row: TagPreviewRow = { urlKey: b.urlKey, url: b.url, title: b.title || b.url, tags, checked: true };
            const at = rowIndex.get(b.urlKey);
            if (at === undefined) {
              rowIndex.set(b.urlKey, rows.length);
              rows.push(row);
            } else {
              rows[at] = row;
            }
          });
        }
        setProgress({ done: Math.min(list.length, i + batchSize), total: list.length });
      }
      if (!mountedRef.current) return;
      const covered = new Set(rows.map((r) => r.urlKey));
      const missing = list.filter((b) => !covered.has(b.urlKey));
      const gained = rows.filter((r) => !beforeCovered.has(r.urlKey)).length;
      if (gained === 0) {
        const errName = (lastError as { name?: string } | null)?.name;
        if (controller.signal.aborted || errName === 'AbortError') pushToast(t('已取消'));
        else if (lastError) {
          pushToast(
            t('生成标签失败：{v0}', { v0: lastError instanceof Error ? lastError.message : String(lastError) }),
          );
        } else pushToast(t('AI 没有返回可用标签'));
        return;
      }
      setPreview(rows);
      setTagMissing(missing);
      if (controller.signal.aborted) {
        pushToast(t('已取消，保留已生成的 {v0} 条预览', { v0: rows.length }));
      } else if (missing.length > 0) {
        pushToast(t('AI 已生成 {v0} 条，还有 {v1} 条未返回标签', { v0: gained, v1: missing.length }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) {
        setProgress(null);
        setBusy(null);
      }
    }
  };

  const applyPreview = async () => {
    if (!preview || batch || busy !== null) return;
    const rows = preview.filter((r) => r.checked);
    if (rows.length === 0) {
      setPreview(null);
      setTagMissing([]);
      return;
    }
    const affected: AffectedItem[] = [];
    const controller = new AbortController();
    setBatch({ label: t('正在写入标签'), done: 0, total: rows.length, controller });
    const tagUpdates = new Map<string, string[]>();
    const res = await runBatch(rows, {
      concurrency: 1,
      signal: controller.signal,
      onProgress: (done, total) => setBatch({ label: t('正在写入标签'), done, total, controller }),
      worker: async (row) => {
        const entry = useAppStore.getState().meta[row.urlKey] ?? {};
        const beforeTags = tagUpdates.get(row.urlKey) ?? entry.tags ?? [];
        const tags = mergeTags(beforeTags, row.tags);
        if (JSON.stringify(beforeTags) === JSON.stringify(tags)) return false;
        tagUpdates.set(row.urlKey, tags);
        return true;
      },
    });
    if (res.cancelled) setBatch(null);
    if (tagUpdates.size > 0) {
      const latest = useAppStore.getState().meta;
      const nextMeta = { ...latest };
      for (const [urlKey, tags] of tagUpdates) {
        const entry = latest[urlKey] ?? {};
        const beforeTags = entry.tags ?? [];
        if (JSON.stringify(beforeTags) === JSON.stringify(tags)) continue;
        nextMeta[urlKey] = { ...entry, tags };
        affected.push({ before: { urlKey, tags: beforeTags }, after: { urlKey, tags } });
      }
      if (affected.length > 0) await setMeta(nextMeta);
    }
    reportBatchFailures(res.failed, res.processed, pushToast);
    const applied = affected.length;
    const rec = {
      id: newOpId(),
      at: Date.now(),
      action: 'tag' as const,
      summary: t('AI 打标签 {v0} 条', { v0: applied }),
      affected,
    };
    if (affected.length > 0) await pushOp(rec);
    await pushAudit({ at: Date.now(), action: 'tag', count: applied, summary: rec.summary });
    setBatch(null);
    setPreview(null);
    setTagMissing([]);
    pushToast(
      res.cancelled
        ? t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: rows.length })
        : t('已为 {v0} 个书签写入标签', { v0: applied }),
      affected.length > 0 ? { label: t('撤销'), run: () => void undo(rec.id) } : undefined,
    );
  };

  const aiRename = async (targets: FlatBookmark[]) => {
    setBusy('rename');
    if (!(await ensureAiReady(settings, (msg) => mountedRef.current && pushToast(msg)))) {
      setBusy(null);
      return;
    }
    if (!mountedRef.current) return;
    const list = aiEligible(targets);
    if (list.length === 0) {
      setBusy(null);
      pushToast(t('没有可以发送的书签'));
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ done: 0, total: list.length });
    try {
      const rows: RenameRow[] = [];
      for (let i = 0; i < list.length; i += 10) {
        if (!mountedRef.current || controller.signal.aborted) break;
        const batch = list.slice(i, i + 10);
        const content = await callChat(
          settings.ai,
          buildRenamePrompt(batch.map((b) => ({ url: b.url, title: b.title })), settings.ai.privacy),
          controller.signal,
        );
        if (!mountedRef.current) return;
        const parsed = parseRenameResponse(content);
        for (const [idxStr, newTitle] of Object.entries(parsed)) {
          const b = batch[Number(idxStr) - 1];
          if (b) rows.push({ bookmark: b, oldTitle: b.title, newTitle, checked: true });
        }
        setProgress({ done: Math.min(list.length, i + 10), total: list.length });
      }
      if (controller.signal.aborted) {
        if (mountedRef.current) pushToast(t('已取消'));
        return;
      }
      if (!mountedRef.current) return;
      if (rows.length === 0) {
        pushToast(t('AI 没有返回可用标题'));
        return;
      }
      setRenamePreview(rows);
    } catch (err) {
      if (!mountedRef.current) return;
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') pushToast(t('已取消'));
      else pushToast(t('重命名失败：{v0}', { v0: e.message ?? String(err) }));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) {
        setProgress(null);
        setBusy(null);
      }
    }
  };

  const applyRenamePreview = () => {
    if (!renamePreview || batch || busy !== null) return;
    const selected = renamePreview.filter((r) => r.checked);
    if (selected.length === 0) return;
    askConfirm(t('把 {v0} 条书签改成 AI 建议的标题？可以在操作记录里撤销。', { v0: selected.length }), () => {
      void (async () => {
        const controller = new AbortController();
        setBatch({ label: t('正在重命名书签'), done: 0, total: selected.length, controller });
        const renamed: { bookmark: FlatBookmark; newTitle: string }[] = [];
        const res = await runBatch(selected, {
          concurrency: 4,
          signal: controller.signal,
          onProgress: (done, total) => setBatch({ label: t('正在重命名书签'), done, total, controller }),
          worker: async (row) => {
            const rec = await updateBookmarkWithRecord(row.bookmark, { title: row.newTitle });
            rec.action = 'rename';
            await pushOp(rec);
            renamed.push({ bookmark: row.bookmark, newTitle: row.newTitle });
            return rec.id;
          },
        });
        reportBatchFailures(res.failed, res.processed, pushToast);
        if (renamed.length > 0) {
          await updateMeta((prev) => {
            const next = { ...prev };
            for (const { bookmark, newTitle } of renamed) {
              const entry = next[bookmark.urlKey] ?? {};
              next[bookmark.urlKey] = {
                ...entry,
                editedAt: Date.now(),
                editedTitle: newTitle,
                editedChanges: nextEditedChanges(
                  entry.editedChanges,
                  {
                    title: bookmark.title,
                    url: bookmark.url,
                    tags: entry.tags ?? [],
                    note: entry.note ?? '',
                    alias: entry.alias ?? '',
                  },
                  { title: newTitle },
                ),
              };
            }
            return next;
          });
        }
        const opIds = res.results.filter((x): x is string => typeof x === 'string');
        await pushAudit({ at: Date.now(), action: 'rename', count: res.processed, summary: t('AI 重命名 {v0} 条', { v0: res.processed }) });
        setBatch(null);
        await reload();
        setRenamePreview(null);
        pushToast(
          res.cancelled
            ? t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: selected.length })
            : t('已重命名 {v0} 条书签', { v0: res.processed }),
          opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
        );
      })();
    });
  };

  const applyLocalRules = async () => {
    if (batch || busy !== null) return;
    const tagRules = rules.filter((r) => r.action.tag);
    const planned = tagRules
      .map((rule) => ({ rule, targets: planRule(rule, index).map((p) => p.bookmark) }))
      .filter((x) => x.targets.length > 0);
    if (planned.length === 0) {
      pushToast(t('还没有带「贴标签」动作的规则'));
      return;
    }
    let tagged = 0;
    const controller = new AbortController();
    setBatch({ label: t('正在按规则打标签'), done: 0, total: planned.length, controller });
    const res = await runBatch(planned, {
      concurrency: 1,
      signal: controller.signal,
      onProgress: (done, total) => setBatch({ label: t('正在按规则打标签'), done, total, controller }),
      worker: async ({ rule, targets }) => {
        const currentMeta = useAppStore.getState().meta;
        const r = await tagBookmarksWithRecord(targets, currentMeta, rule.action.tag!);
        if (r.record.affected.length === 0) return null;
        await setMeta(r.meta);
        await pushOp(r.record);
        tagged += r.record.affected.length;
        return r.record.id;
      },
    });
    reportBatchFailures(res.failed, res.processed, pushToast);
    const opIds = res.results.filter((x): x is string => typeof x === 'string');
    await pushAudit({ at: Date.now(), action: 'tag', count: tagged, summary: t('按规则打标签 {v0} 条', { v0: tagged }) });
    setBatch(null);
    pushToast(
      res.cancelled
        ? t('已取消，完成 {v0}/{v1}，可撤销', { v0: res.processed, v1: planned.length })
        : t('已按规则打标签 {v0} 条', { v0: tagged }),
      opIds.length > 0 ? { label: t('撤销'), run: () => void undoAll(opIds) } : undefined,
    );
  };

  const createTag = async () => {
    const name = newTag.trim();
    if (!name) return;
    if (tagCounts.some(([t]) => t === name)) {
      pushToast(t('标签「{v0}」已经存在', { v0: name }));
      return;
    }
    await updateSettings((cur) => ({ ...cur, customTags: [...(cur.customTags ?? []), name] }));
    setNewTag('');
    setNewTagOpen(false);
    pushToast(t('已新建标签「{v0}」', { v0: name }));
  };

  const executeRename = (oldName: string, rawNext: string) => {
    const next = rawNext.trim();
    if (!next || next === oldName) return;
    askConfirm(t('把标签「{v0}」改名为「{v1}」？', { v0: oldName, v1: next }), () => {
      void (async () => {
        const { nextMeta, affected } = rewriteTagEntries(useAppStore.getState().meta, oldName, next);
        await setMeta(nextMeta);
        const custom = useAppStore.getState().settings.customTags ?? [];
        const nextCustom = custom.includes(oldName) ? [...new Set(custom.map((tagName) => (tagName === oldName ? next : tagName)))] : custom;
        const customChanged = JSON.stringify(custom) !== JSON.stringify(nextCustom);
        if (customChanged) await updateSettings((cur) => ({ ...cur, customTags: nextCustom }));
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'tag' as const,
          summary: t('标签改名：{v0} 改为 {v1}', { v0: oldName, v1: next }),
          affected,
          ...(customChanged ? { customTagsBefore: custom, customTagsAfter: nextCustom } : {}),
        };
        await pushOp(rec);
        if (filterTag === oldName) setFilterTag(next);
        await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
        setRenameDialog(null);
        pushToast(t('标签「{v0}」已改名为「{v1}」', { v0: oldName, v1: next }), { label: t('撤销'), run: () => void undo(rec.id) });
      })();
    });
  };

  const deleteTag = (name: string) => {
    askConfirm(t('删除标签「{v0}」？书签本身不受影响。', { v0: name }), () => {
      void (async () => {
        const { nextMeta, affected } = rewriteTagEntries(useAppStore.getState().meta, name, null);
        await setMeta(nextMeta);
        const custom = useAppStore.getState().settings.customTags ?? [];
        const nextCustom = custom.includes(name) ? custom.filter((tagName) => tagName !== name) : custom;
        const customChanged = JSON.stringify(custom) !== JSON.stringify(nextCustom);
        if (customChanged) await updateSettings((cur) => ({ ...cur, customTags: nextCustom }));
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'tag' as const,
          summary: t('删除标签「{v0}」', { v0: name }),
          affected,
          ...(customChanged ? { customTagsBefore: custom, customTagsAfter: nextCustom } : {}),
        };
        await pushOp(rec);
        if (filterTag === name) setFilterTag(null);
        await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
        pushToast(t('已删除标签「{v0}」', { v0: name }), { label: t('撤销'), run: () => void undo(rec.id) });
      })();
    }, true);
  };

  const executeMerge = (from: string, to: string) => {
    const target = to.trim();
    if (!from || !target || from === target) return;
    void (async () => {
      const { nextMeta, affected } = rewriteTagEntries(useAppStore.getState().meta, from, target);
      await setMeta(nextMeta);
      const custom = useAppStore.getState().settings.customTags ?? [];
      const nextCustom =
        custom.includes(from) || custom.includes(target)
          ? [...new Set([...custom.filter((tagName) => tagName !== from), target])]
          : custom;
      const customChanged = JSON.stringify(custom) !== JSON.stringify(nextCustom);
      if (customChanged) await updateSettings((cur) => ({ ...cur, customTags: nextCustom }));
      const rec = {
        id: newOpId(),
        at: Date.now(),
        action: 'tag' as const,
        summary: t('合并标签：{v0} 到 {v1}', { v0: from, v1: target }),
        affected,
        ...(customChanged ? { customTagsBefore: custom, customTagsAfter: nextCustom } : {}),
      };
      await pushOp(rec);
      if (filterTag === from) setFilterTag(target);
      setMergeDialog(null);
      await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
      pushToast(t('已把「{v0}」合并到「{v1}」', { v0: from, v1: target }), { label: t('撤销'), run: () => void undo(rec.id) });
    })();
  };

  const saveNote = async (b: FlatBookmark) => {
    const currentMeta = useAppStore.getState().meta;
    const entry = currentMeta[b.urlKey] ?? {};
    const note = noteDraft.trim() || undefined;
    const alias = aliasDraft.trim() || undefined;
    if ((entry.note ?? undefined) === note && (entry.alias ?? undefined) === alias) {
      setEditingId(null);
      return;
    }
    const rec = {
      id: newOpId(),
      at: Date.now(),
      action: 'tag' as const,
      summary: t('修改「{v0}」的备注', { v0: b.title || b.url }),
      affected: [
        {
          bookmarkId: b.id,
          before: { urlKey: b.urlKey, note: entry.note ?? null, alias: entry.alias ?? null },
          after: { urlKey: b.urlKey, note: note ?? null, alias: alias ?? null },
        },
      ],
    };
    await updateMeta((prev) => {
      const prevEntry = prev[b.urlKey] ?? {};
      const nextChanges = nextEditedChanges(
        prevEntry.editedChanges,
        {
          title: b.title,
          url: b.url,
          tags: prevEntry.tags ?? [],
          note: prevEntry.note ?? '',
          alias: prevEntry.alias ?? '',
        },
        { note: note ?? '', alias: alias ?? '' },
      );
      return {
        ...prev,
        [b.urlKey]: {
          ...prevEntry,
          note,
          alias,
          editedAt: Date.now(),
          editedTitle: b.title,
          editedChanges: nextChanges,
        },
      };
    });
    await pushOp(rec);
    await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: rec.summary });
    setEditingId(null);
    pushToast(t('已保存备注'), { label: t('撤销'), run: () => void undo(rec.id) });
  };

  const applyTagToBookmark = async (b: FlatBookmark, tag: string) => {
    const res = await tagBookmarksWithRecord([b], useAppStore.getState().meta, tag);
    if (res.record.affected.length === 0) {
      pushToast(t('已经有「{v0}」标签了', { v0: tag }));
      return;
    }
    await setMeta(res.meta);
    await pushOp(res.record);
    await pushAudit({ at: Date.now(), action: 'tag', count: 1, summary: res.record.summary });
    pushToast(t('已给「{v0}」打标签「{v1}」', { v0: b.title || b.url, v1: tag }), { label: t('撤销'), run: () => void undo(res.record.id) });
  };

  return (
    <div className="page">
      <PageHeader title={t('标签')} subtitle={t('给书签贴标签，按标签快速找到')}>
        <button
          type="button"
          className={`btn ${aiReady ? 'btn-primary' : 'btn'}`}
          disabled={busy !== null || batch !== null || !aiReady || untagged.length === 0}
          title={aiReady ? undefined : t('需先配置 AI 助手')}
          onClick={() => void generateTags(untagged)}
        >
          {aiReady ? <Sparkles size={14} aria-hidden /> : <Lock size={14} aria-hidden />}
          {busy === 'tags' ? t('生成中…') : t('AI 打标签（{v0} 条未打）', { v0: untagged.length })}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy !== null || batch !== null || !aiReady || eligible.length === 0}
          title={aiReady ? undefined : t('需先配置 AI 助手')}
          onClick={() => void generateTags(eligible.slice(0, 10))}
        >
          {t('先试 10 条')}</button>
        <button
          type="button"
          className="btn"
          disabled={busy !== null || batch !== null || !aiReady}
          title={aiReady ? undefined : t('需先配置 AI 助手')}
          onClick={() => void aiRename(untagged.length > 0 ? untagged : index.bookmarks)}
        >
          {busy === 'rename' ? t('重命名中…') : t('AI 改标题')}
        </button>
        <button type="button" className="btn" disabled={batch !== null || busy !== null || rules.filter((r) => r.action.tag).length === 0} onClick={() => void applyLocalRules()}>
          <Wand2 size={14} aria-hidden />
          {t('按规则打标签')}</button>
      </PageHeader>

      {progress && (
        <div className="card">
          <div className="card-body">
            <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-3)]">
              <span>{t('AI 生成中 {v0} / {v1}', { v0: progress.done, v1: progress.total })}</span>
              <button type="button" className="btn btn-sm" onClick={() => abortRef.current?.abort()}>
                {t('取消')}</button>
            </div>
            <ProgressBar percent={Math.round((progress.done / progress.total) * 100)} />
          </div>
        </div>
      )}

      {batch && (
        <BatchProgress
          done={batch.done}
          total={batch.total}
          label={batch.label}
          onCancel={() => batch.controller.abort()}
        />
      )}

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />

        {preview && (
          <section className="card card-sub">
            <div className="card-head">
              <div>
                <h2 className="text-sm font-semibold">{t('AI 标签预览')}</h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">{t('勾选要写入的标签，已选 {v0} / {v1}', { v0: preview.filter((r) => r.checked).length, v1: preview.length })}</p>
                {tagMissing.length > 0 && (
                  <p className="mt-0.5 text-xs text-[var(--text-3)]">
                    {t('还有 {v0} 条 AI 未返回标签', { v0: tagMissing.length })}
                  </p>
                )}
                {ineligibleUntagged > 0 && (
                  <p className="mt-0.5 text-xs text-[var(--text-3)]">
                    {t('有 {v0} 条未打标签的书签不会发给 AI（内网地址/含账号密码）', { v0: ineligibleUntagged })}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {tagMissing.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy !== null || batch !== null}
                    onClick={() => void generateTags(tagMissing, true)}
                  >
                    {t('重试未返回')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy !== null || batch !== null}
                  onClick={() => {
                    setPreview(null);
                    setTagMissing([]);
                  }}
                >
                  {t('取消')}
                </button>
                <button type="button" className="btn btn-sm btn-primary" disabled={busy !== null || batch !== null} onClick={() => void applyPreview()}>
                  {t('写入选中标签')}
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
                <h2 className="text-sm font-semibold">{t('AI 改标题对比')}</h2>
                <p className="mt-0.5 text-xs text-[var(--text-3)]">{t('已选 {v0} / {v1}', { v0: renamePreview.filter((r) => r.checked).length, v1: renamePreview.length })}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="btn btn-sm" disabled={busy !== null || batch !== null} onClick={() => setRenamePreview(null)}>
                  {t('取消')}</button>
                <button type="button" className="btn btn-sm btn-primary" disabled={busy !== null || batch !== null} onClick={applyRenamePreview}>
                  {t('应用选中标题')}</button>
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
          title={t('全部标签 {v0} 个', { v0: tagCounts.length })}
          className={`tags-sticky origin-top transition-[transform,box-shadow,border-color] duration-[400ms] ease-out ${
            mainScrolled ? 'sticky top-2 z-30 shadow-xl' : ''
          }`}
          style={
            mainScrolled
              ? { transform: 'scale(1.02)', boxShadow: '0 18px 44px rgba(0, 0, 0, 0.24)', borderColor: 'var(--accent)' }
              : { transform: 'scale(1)' }
          }
        >
          <div ref={gridRef} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${tagCols}, minmax(0, 1fr))` }}>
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
                  <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      draggable={false}
                      className="icon-btn !h-6 !w-6"
                      onClick={() => setMergeDialog({ from: name, to: '', name: '' })}
                      aria-label={t('合并到其他标签')}
                      title={t('合并到其他标签')}
                    >
                      <Merge size={12} aria-hidden />
                    </button>
                    <button
                      type="button"
                      draggable={false}
                      className="icon-btn !h-6 !w-6"
                      onClick={() => setRenameDialog({ from: name, name })}
                      aria-label={t('重命名标签 {v0}', { v0: name })}
                    >
                      <Pencil size={12} aria-hidden />
                    </button>
                    <button
                      type="button"
                      draggable={false}
                      className="icon-btn !h-6 !w-6 hover:!text-[var(--danger)]"
                      onClick={() => deleteTag(name)}
                      aria-label={t('删除标签 {v0}', { v0: name })}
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
              aria-label={t('新建标签')}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden />
              <span className="text-[13px]">{t('新建标签')}</span>
            </button>
            {mustCollapse && (
              <button
                type="button"
                className="tag-add-card"
                onClick={() => setTagExpanded((v) => !v)}
                aria-expanded={tagExpanded}
                aria-label={tagExpanded ? t('收起标签') : t('展开其余 {v0} 个标签', { v0: hiddenCount })}
              >
                <span className="text-[13px]">{tagExpanded ? t('收起') : t('还有 {v0} 个', { v0: hiddenCount })}</span>
              </button>
            )}
          </div>

          {filterTag && (
            <div className="mt-3 flex items-center gap-2 text-xs text-[var(--text-3)]">
              <span>{t('正在只看「{v0}」', { v0: filterTag })}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFilterTag(null)}>
                {t('查看全部')}</button>
            </div>
          )}
        </Section>

        <Section
          id="tags-all"
          title={filterTag ? t('标签「{v0}」下的书签 {v1} 条', { v0: filterTag, v1: matching.length }) : t('全部书签（{v0} 条）', { v0: matching.length })}
          action={
            filterTag ? (
              <button type="button" className="btn btn-sm" onClick={() => setFilterTag(null)}>
                {t('清除筛选')}</button>
            ) : undefined
          }
        >
          {matching.length === 0 ? (
            <EmptyState
              icon={Tag}
              title={filterTag ? t('这个标签下还没有书签') : t('还没有书签')}
              action={
                filterTag
                  ? { label: t('查看全部'), onClick: () => setFilterTag(null) }
                  : { label: t('去总览'), onClick: () => setRoute('overview') }
              }
            />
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
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-48">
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
                        <div className="mt-0.5 truncate text-xs text-[var(--text-3)]">{b.folderPath || t('根目录')}</div>
                        {entry.note && <div className="mt-1 truncate text-xs text-[var(--text-2)]">{t('备注：')}{entry.note}</div>}
                      </div>
                      <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5">
                        {(entry.tags ?? []).map((t) => (
                          <span key={t} className={`tag-chip max-w-full break-all ${tagColorClass(t)}`}>
                            {t}
                          </span>
                        ))}
                        <button
                          type="button"
                          className="icon-btn opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100"
                          aria-label={t('编辑备注')}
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
                        <input className="input max-w-48 py-1 text-xs min-h-9 sm:min-h-[30px] sm:py-1" aria-label={t('别名')} placeholder={t('别名')} value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} />
                        <input className="input max-w-64 py-1 text-xs min-h-9 sm:min-h-[30px] sm:py-1" aria-label={t('备注')} placeholder={t('备注')} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void saveNote(b)}>
                          {t('保存')}</button>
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
                  {t('仅显示前 {v0} 条，共 {v1} 条；到「全部书签」页可按标签筛选查看更多。', { v0: shown.length, v1: matching.length })}</div>
              )}
            </div>
          )}
        </Section>
      </ThreeState>

      <Dialog open={newTagOpen} onClose={() => setNewTagOpen(false)} label={t('新建标签')}>
        <div className="space-y-4 p-6">
          <h2 className="text-base font-bold">{t('新建标签')}</h2>
          <input
            className="input"
            aria-label={t('标签名称')}
            placeholder={t('标签名称')}
            value={newTag}
            autoFocus
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void createTag();
            }}
          />
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn" onClick={() => setNewTagOpen(false)}>
              {t('取消')}</button>
            <button type="button" className="btn btn-primary" disabled={!newTag.trim()} onClick={() => void createTag()}>
              {t('创建')}</button>
          </div>
        </div>
      </Dialog>

      <Dialog open={renameDialog !== null} onClose={() => setRenameDialog(null)} label={t('重命名标签')}>
        {renameDialog && (
          <div className="space-y-4 p-6">
            <h2 className="text-base font-bold">{t('重命名标签')}</h2>
            <p className="text-sm text-[var(--text-2)]">{t('把「{v0}」改名为：', { v0: renameDialog.from })}</p>
            <input
              className="input"
              aria-label={t('标签名称')}
              value={renameDialog.name}
              autoFocus
              onChange={(e) => setRenameDialog({ ...renameDialog, name: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') executeRename(renameDialog.from, renameDialog.name);
              }}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn" onClick={() => setRenameDialog(null)}>
                {t('取消')}</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!renameDialog.name.trim() || renameDialog.name.trim() === renameDialog.from}
                onClick={() => executeRename(renameDialog.from, renameDialog.name)}
              >
                {t('保存')}</button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={mergeDialog !== null} onClose={() => setMergeDialog(null)} label={t('合并标签')}>
        {mergeDialog && (
          <div className="space-y-4 p-6">
            <h2 className="text-base font-bold">{t('合并标签')}</h2>
            <p className="text-sm text-[var(--text-2)]">
              {mergeDialog.to
                ? t('把「{v0}」合并到「{v1}」', { v0: mergeDialog.from, v1: mergeDialog.to })
                : t('把「{v0}」合并到其他标签', { v0: mergeDialog.from })}
            </p>
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('合并后的标签名称')}</span>
              <input
                className="input"
                aria-label={t('合并后的标签名称')}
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
                {t('取消')}</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!mergeDialog.name.trim()}
                onClick={() => executeMerge(mergeDialog.from, mergeDialog.name)}
              >
                {t('合并')}</button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
