import { getLang, t, tn } from '../../core/i18n';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Merge, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore, type OrganizeTurn } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { REASONING_EFFORTS, callChat, type ReasoningEffort } from '../../core/ai/providers';
import { TabStrip } from '../components/TabStrip';
import {
  allFolderPaths,
  buildAssignPrompt,
  buildRefinePrompt,
  buildOrganizePrompt,
  buildTaxonomyPrompt,
  coverageOf,
  breakdownPromptTokens,
  fillUnassigned,
  mergePlanPath,
  movePlanBookmark,
  movePlanBookmarkOrder,
  movePlanRow,
  parseAssignments,
  parseTaxonomy,
  planFromAssignments,
  removePlanPath,
  reorderPlanBookmark,
  reorderPlanRow,
  remapRowsToTaxonomy,
  renamePlanPath,
  sampleForTaxonomy,
  ORGANIZE_BATCH_SIZE,
  ORGANIZE_TOKEN_BUDGET,
  type PlanRow,
  type TaxonomyNode,
} from '../../core/organize';
import { bookmarksInFolder } from '../../core/bookmarks-view';
import { hostOf } from '../../core/url';
import { ensureAiReady, isAiReady } from '../lib/permissions';
import { findChildFolder, findOrCreateFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { deleteFolderTreesWithRecord, moveBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { findEmptyFolders } from '../../core/folder';
import { downloadText } from '../lib/download';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { ThreeState } from '../components/ThreeState';
import { AiNotice } from '../components/AiNotice';
import { Favicon } from '../components/Favicon';
import { BatchProgress } from '../components/BatchProgress';

const AI_ROOT_LEGACY = 'AI 整理';

function turnText(turns: OrganizeTurn[]): string {
  return turns
    .map((turn, i) => {
      const parts = [t('第 {v0} 轮', { v0: i + 1 }), t('【发给 AI】'), turn.prompt];
      if (turn.reply !== undefined) parts.push(t('【AI 返回】'), turn.reply || t('（空）'));
      if (turn.error) parts.push(t('【失败】{v0}', { v0: turn.error }));
      if (turn.summary) parts.push(t('【结果】{v0}', { v0: turn.summary }));
      return parts.join('\n');
    })
    .join('\n\n');
}

export function OrganizePage() {
  const index = useAppStore((s) => s.index);
  const settings = useAppStore((s) => s.settings);
  const pushOp = useAppStore((s) => s.pushOp);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const turns = useUiStore((s) => s.organizeTurns);
  const pushTurn = useUiStore((s) => s.pushOrganizeTurn);
  const patchTurn = useUiStore((s) => s.patchOrganizeTurn);
  const appendOrganizeTurn = useUiStore((s) => s.appendOrganizeTurn);
  const clearTurns = useUiStore((s) => s.clearOrganizeTurns);
  const appendTurnRef = useRef(appendOrganizeTurn);
  appendTurnRef.current = appendOrganizeTurn;
  const draft = useUiStore((s) => s.organizeDraft);
  const setDraft = useUiStore((s) => s.setOrganizeDraft);
  const resetDraft = useUiStore((s) => s.resetOrganizeDraft);
  const scopeId = draft.scopeId;
  const setScopeId = (v: string) => setDraft({ scopeId: v });
  const generatedDepth = draft.generatedDepth;
  const setGeneratedDepth = (d: 1 | 2 | 3) => setDraft({ generatedDepth: d });
  const rootCount = draft.rootCount ?? null;
  const setRootCount = (v: number | null) => setDraft({ rootCount: v });
  const setTaxonomy = (v: TaxonomyNode[] | null) => setDraft({ taxonomy: v });
  const rows = draft.rows;
  const setRows = (v: PlanRow[] | null | ((prev: PlanRow[] | null) => PlanRow[] | null)) =>
    setDraft({ rows: typeof v === 'function' ? v(draft.rows) : v });
  const aiRootAction = draft.aiRootAction;
  const setAiRootAction = (v: 'new' | 'merge') => setDraft({ aiRootAction: v });
  const pendingDeletes = draft.pendingDeletes;
  const setPendingDeletes = (v: string[] | null) => setDraft({ pendingDeletes: v });
  const [busy, setBusy] = useState(false);
  const [applyProgress, setApplyProgress] = useState<{ done: number; total: number } | null>(null);
  useNavProgress('organize', busy ? 'busy' : applyProgress);
  const [progress, setProgress] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showUncovered, setShowUncovered] = useState(false);
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [refineText, setRefineText] = useState('');
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [mergeFrom, setMergeFrom] = useState<string | null>(null);
  const [mergeTarget, setMergeTarget] = useState('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [dragRowPath, setDragRowPath] = useState<string | null>(null);
  const [rowDrop, setRowDrop] = useState<{ path: string; after: boolean } | null>(null);
  const rowDragRef = useRef<string | null>(null);
  const [dragBookmarkId, setDragBookmarkId] = useState<string | null>(null);
  const [bmDrop, setBmDrop] = useState<{ id: string; after: boolean } | null>(null);
  const bmDragRef = useRef<{ id: string; path: string } | null>(null);
  const aiReady = isAiReady(settings);
  const aiRoot = t('AI 整理');
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const folders = useMemo(() => index.folders.filter((f) => f.depth <= 1), [index]);
  const scopeBookmarks = useMemo(
    () => bookmarksInFolder(index, scopeId === 'all' ? null : scopeId),
    [index, scopeId],
  );
  const scopeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const byPath = new Map<string, string>();
    for (const f of folders) {
      counts.set(f.id, 0);
      byPath.set(f.path, f.id);
    }
    for (const b of index.bookmarks) {
      const path = b.folderPath;
      if (!path) continue;
      let start = 0;
      for (;;) {
        const slash = path.indexOf('/', start);
        const prefix = slash === -1 ? path : path.slice(0, slash);
        const id = byPath.get(prefix);
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
        if (slash === -1) break;
        start = slash + 1;
      }
    }
    return counts;
  }, [index, folders]);

  const fullPrompt = useMemo(
    () => buildOrganizePrompt(scopeBookmarks, settings.ai.privacy, generatedDepth, rootCount),
    [scopeBookmarks, settings.ai.privacy, generatedDepth, rootCount, getLang()],
  );
  const tokenInfo = useMemo(() => breakdownPromptTokens(fullPrompt), [fullPrompt]);
  const fullTokens = tokenInfo.total;
  const batches = Math.ceil(fullTokens / ORGANIZE_TOKEN_BUDGET);
  const tooBig = fullTokens > ORGANIZE_TOKEN_BUDGET;

  const bookmarksById = useMemo(() => index.bookmarksById, [index]);
  const viewRows = rows ?? [];
  const rowStats = useMemo(() => countRows(viewRows), [viewRows]);
  const coverage = useMemo(
    () => coverageOf(viewRows, scopeBookmarks.map((b) => b.id)),
    [viewRows, scopeBookmarks],
  );
  const uncovered = useMemo(
    () => coverage.unclassified.map((id) => bookmarksById.get(id)).filter((b): b is NonNullable<typeof b> => Boolean(b)),
    [coverage.unclassified, bookmarksById],
  );
  const groupedPreview = useMemo(() => {
    const map = new Map<string, { root: string; count: number; rows: PlanRow[]; children: number }>();
    for (const r of viewRows) {
      const root = r.path.split('/')[0];
      const g = map.get(root) ?? { root, count: 0, rows: [], children: 0 };
      g.rows.push(r);
      g.count += r.bookmarkIds.length;
      if (r.path !== root) g.children++;
      map.set(root, g);
    }
    return [...map.values()];
  }, [viewRows]);

  const selectedRow = useMemo(
    () => viewRows.find((r) => r.path === selectedPath) ?? viewRows[0] ?? null,
    [viewRows, selectedPath],
  );
  const activePath = selectedRow?.path ?? null;
  const allPaths = useMemo(() => viewRows.map((r) => r.path), [viewRows]);
  const selectedBookmarks = useMemo(
    () =>
      (selectedRow?.bookmarkIds ?? [])
        .map((id) => bookmarksById.get(id))
        .filter((b): b is NonNullable<typeof b> => Boolean(b)),
    [selectedRow, bookmarksById],
  );

  const resetPlan = () => {
    resetDraft();
    setShowAll(false);
    setShowUncovered(false);
    setEditingPath(null);
    setMergeFrom(null);
    clearRowDrag();
    clearBmDrag();
    clearTurns();
  };

  const rowParent = (path: string): string => path.split('/').slice(0, -1).join('/');
  const sameRowLevel = (a: string, b: string): boolean => rowParent(a) === rowParent(b);
  const dropSide = (e: DragEvent<HTMLElement>): 'before' | 'after' => {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
  };
  const dropShadow = (after: boolean) => (after ? 'inset 0 -2px 0 var(--accent)' : 'inset 0 2px 0 var(--accent)');

  const clearRowDrag = () => {
    rowDragRef.current = null;
    setDragRowPath(null);
    setRowDrop(null);
  };
  const startRowDrag = (e: DragEvent<HTMLElement>, path: string) => {
    rowDragRef.current = path;
    setDragRowPath(path);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-baozi-organize-row', path);
  };
  const overRow = (e: DragEvent<HTMLElement>, path: string) => {
    const src = rowDragRef.current;
    if (!src || src === path || !sameRowLevel(src, path)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const after = dropSide(e) === 'after';
    setRowDrop((prev) => (prev?.path === path && prev.after === after ? prev : { path, after }));
  };
  const leaveRow = (e: DragEvent<HTMLElement>, path: string) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setRowDrop((prev) => (prev?.path === path ? null : prev));
  };
  const dropRow = (e: DragEvent<HTMLElement>, path: string) => {
    const src = rowDragRef.current;
    if (!src || src === path || !sameRowLevel(src, path) || !rows) return;
    e.preventDefault();
    setRows(reorderPlanRow(rows, src, path, dropSide(e) === 'after' ? 'after' : 'before'));
    clearRowDrag();
  };

  const clearBmDrag = () => {
    bmDragRef.current = null;
    setDragBookmarkId(null);
    setBmDrop(null);
  };
  const startBmDrag = (e: DragEvent<HTMLElement>, id: string, path: string) => {
    bmDragRef.current = { id, path };
    setDragBookmarkId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-baozi-organize-bookmark', id);
  };
  const overBm = (e: DragEvent<HTMLElement>, id: string) => {
    const src = bmDragRef.current;
    if (!src || src.id === id || !activePath || src.path !== activePath) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const after = dropSide(e) === 'after';
    setBmDrop((prev) => (prev?.id === id && prev.after === after ? prev : { id, after }));
  };
  const leaveBm = (e: DragEvent<HTMLElement>, id: string) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setBmDrop((prev) => (prev?.id === id ? null : prev));
  };
  const dropBm = (e: DragEvent<HTMLElement>, id: string) => {
    const src = bmDragRef.current;
    if (!src || src.id === id || !activePath || src.path !== activePath || !rows) return;
    e.preventDefault();
    setRows(reorderPlanBookmark(rows, activePath, src.id, id, dropSide(e) === 'after' ? 'after' : 'before'));
    clearBmDrag();
  };

  const propose = async () => {
    setBusy(true);
    if (!(await ensureAiReady(settings, (msg) => mountedRef.current && pushToast(msg)))) {
      setBusy(false);
      return;
    }
    if (!mountedRef.current) return;
    if (scopeBookmarks.length === 0) {
      setBusy(false);
      pushToast(t('整理范围内没有书签'));
      return;
    }
    setProgress(null);
    setPendingDeletes(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const depth = generatedDepth;
    const rootLimit = rootCount;
    try {
      if (!tooBig) {
        const prompt = fullPrompt;
        const turn = pushTurn({ prompt, reply: '' });
        const content = await callChat(settings.ai, prompt, controller.signal, (chunk) =>
          appendTurnRef.current(turn, chunk),
        );
        if (!mountedRef.current) return;
        const allowed = new Set(scopeBookmarks.map((b) => b.id));
        const nodes = parseTaxonomy(content, allowed, depth, rootLimit);
        if (nodes.length === 0) {
          patchTurn(turn, { reply: content, summary: t('没有解析出可用分类') });
          pushToast(t('AI 没有返回可用的分类方案'));
          return;
        }
        const plan = flattenPlan(nodes);
        const filled = fillUnassigned(plan, scopeBookmarks);
        const counts = countRows(filled);
        patchTurn(turn, {
          reply: content,
          summary: t('解析出 {v0} 个分类，覆盖 {v1} 条书签；未归类已按分类名兜底，归入「其他」{v2}', { v0: counts.folders, v1: counts.bookmarks, v2: filled.some((r) => r.path === t('其他')) ? t('（有）') : '' }),
        });
        setTaxonomy(nodes);
        setRows(filled);
      } else {
        // 两阶段：先抽样定分类树，再分批分配
        const sample = sampleForTaxonomy(scopeBookmarks);
        const taxPrompt = buildTaxonomyPrompt(sample, settings.ai.privacy, depth, rootLimit);
        const taxTurn = pushTurn({ prompt: taxPrompt, reply: '' });
        const taxContent = await callChat(settings.ai, taxPrompt, controller.signal, (chunk) =>
          appendTurnRef.current(taxTurn, chunk),
        );
        if (!mountedRef.current) return;
        const nodes = parseTaxonomy(taxContent, new Set(), depth, rootLimit);
        if (nodes.length === 0) {
          patchTurn(taxTurn, { reply: taxContent, summary: t('没有解析出可用分类树') });
          pushToast(t('AI 没有返回可用的分类方案'));
          return;
        }
        const paths = allFolderPaths(nodes);
        patchTurn(taxTurn, { reply: taxContent, summary: t('设计出 {v0} 个分类路径（抽样 {v1} 条）', { v0: paths.length, v1: sample.length }) });
        setTaxonomy(nodes);
        const allowed = new Set(scopeBookmarks.map((b) => b.id));
        const assignments: Record<string, string> = {};
        for (let i = 0; i < scopeBookmarks.length; i += ORGANIZE_BATCH_SIZE) {
          if (!mountedRef.current || controller.signal.aborted) break;
          const batch = scopeBookmarks.slice(i, i + ORGANIZE_BATCH_SIZE);
          setProgress(t('分配中 {v0}/{v1}', { v0: Math.min(scopeBookmarks.length, i + ORGANIZE_BATCH_SIZE), v1: scopeBookmarks.length }));
          const assignPrompt = buildAssignPrompt(batch, paths, settings.ai.privacy);
          const assignTurn = pushTurn({ prompt: assignPrompt, reply: '' });
          const content = await callChat(settings.ai, assignPrompt, controller.signal, (chunk) =>
            appendTurnRef.current(assignTurn, chunk),
          );
          if (!mountedRef.current) return;
          const part = parseAssignments(content, allowed, new Set(paths));
          Object.assign(assignments, part);
          patchTurn(assignTurn, { reply: content, summary: t('本批分配 {v0} 条', { v0: Object.keys(part).length }) });
        }
        if (controller.signal.aborted) {
          if (mountedRef.current) pushToast(t('已取消'));
          return;
        }
        if (!mountedRef.current) return;
        const plan = planFromAssignments(nodes, assignments);
        const filled = fillUnassigned(plan, scopeBookmarks);
        setRows(filled);
        setProgress(null);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      const e = err as { name?: string; message?: string };
      const message = e.message ?? String(err);
      if (e.name === 'AbortError') {
        pushTurn({ prompt: t('（已取消）'), error: t('已取消') });
        pushToast(t('已取消'));
      } else {
        pushToast(t('生成分类失败：{v0}', { v0: message }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) {
        setBusy(false);
        setProgress(null);
      }
    }
  };

  const refine = async () => {
    if (!rows || !refineText.trim()) return;
    setBusy(true);
    if (!(await ensureAiReady(settings, (msg) => mountedRef.current && pushToast(msg)))) {
      setBusy(false);
      return;
    }
    if (!mountedRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const prompt = buildRefinePrompt(rows, refineText, generatedDepth, rootCount);
    const turn = pushTurn({ prompt, reply: '' });
    try {
      const content = await callChat(settings.ai, prompt, controller.signal, (chunk) =>
        appendTurnRef.current(turn, chunk),
      );
      if (!mountedRef.current) return;
      const nodes = parseTaxonomy(content, new Set(), generatedDepth, rootCount);
      if (nodes.length === 0) {
        patchTurn(turn, { reply: content, summary: t('没有解析出可用方案') });
        pushToast(t('AI 没有返回可用方案，换个说法试试'));
        return;
      }
      if (!mountedRef.current) return;
      const remapped = remapRowsToTaxonomy(rows, nodes);
      const next = fillUnassigned(remapped, scopeBookmarks);
      const counts = countRows(next);
      patchTurn(turn, { reply: content, summary: t('调整后 {v0} 个分类，{v1} 条书签', { v0: counts.folders, v1: counts.bookmarks }) });
      setTaxonomy(nodes);
      setRows(next);
      setRefineText('');
      pushToast(t('方案已更新'));
    } catch (err) {
      if (!mountedRef.current) return;
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        patchTurn(turn, { error: t('已取消') });
        pushToast(t('已取消'));
      } else {
        const message = e.message ?? String(err);
        patchTurn(turn, { error: message });
        pushToast(t('调整失败：{v0}', { v0: message }));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setBusy(false);
    }
  };

  const apply = () => {
    if (!rows) return;
    const counts = countRows(rows);
    if (counts.bookmarks === 0) {
      pushToast(t('方案里还没有书签，先调整方案'));
      return;
    }
    const removable = sourceFoldersToEmpty();
    const dirText =
      aiRootAction === 'merge'
        ? t('并入已有的「{v0}」目录（同名子目录会合并，原有书签留在原处）', { v0: aiRoot })
        : t('新建「{v0}」目录（已存在则自动编号）', { v0: aiRoot });
    const cleanText = removable > 0 ? t('；整理后约有 {v0} 个源目录会被移空，稍后单独确认是否清理', { v0: removable }) : '';
    askConfirm(
      t('把 {v0} 条书签分到 {v1} 个分类里，{v2}？执行前会自动创建恢复点{v3}。', { v0: counts.bookmarks, v1: counts.folders, v2: dirText, v3: cleanText }),
      () => {
        setApplyProgress({ done: 0, total: counts.bookmarks });
        void (async () => {
          await snapshotBeforeChange();
          const barId = await firstRootFolderId();
          let rootId: string;
          const findAiRoot = async (): Promise<string | null> =>
            (await findChildFolder(barId, aiRoot)) ??
            (aiRoot !== AI_ROOT_LEGACY ? await findChildFolder(barId, AI_ROOT_LEGACY) : null);
          if (aiRootAction === 'merge') {
            rootId = (await findAiRoot()) ?? (await findOrCreateFolder(barId, aiRoot));
          } else {
            const existing = await findAiRoot();
            if (!existing) {
              rootId = await findOrCreateFolder(barId, aiRoot);
            } else {
              let n = 2;
              let name = `${aiRoot} ${n}`;
              while (await findChildFolder(barId, name)) {
                n++;
                name = `${aiRoot} ${n}`;
              }
              rootId = await findOrCreateFolder(barId, name);
            }
          }
          const folderIdByPath = new Map<string, string>();
          const ensurePath = async (path: string): Promise<string> => {
            const cached = folderIdByPath.get(path);
            if (cached) return cached;
            const parts = path.split('/').filter(Boolean);
            let parent = rootId!;
            let acc = '';
            for (const part of parts) {
              acc = acc ? `${acc}/${part}` : part;
              const existing = folderIdByPath.get(acc);
              if (existing) {
                parent = existing;
                continue;
              }
              const id = await findOrCreateFolder(parent, part);
              folderIdByPath.set(acc, id);
              parent = id;
            }
            return parent;
          };
          let moved = 0;
          const affectedSourceFolders = new Set<string>();
          for (const row of rows) {
            const targets = row.bookmarkIds
              .map((id) => index.bookmarksById.get(id))
              .filter((b): b is NonNullable<typeof b> => Boolean(b));
            if (targets.length === 0) continue;
            for (const b of targets) {
              let folder = index.foldersById.get(b.folderId);
              while (folder && folder.depth >= 1) {
                affectedSourceFolders.add(folder.id);
                folder = folder.parentId ? index.foldersById.get(folder.parentId) : undefined;
              }
            }
            const targetFolder = await ensurePath(row.path);
            const rec = await moveBookmarksWithRecord(targets, targetFolder);
            await pushOp(rec);
            moved += targets.length;
            setApplyProgress({ done: moved, total: counts.bookmarks });
          }
          await reload();
          const after = useAppStore.getState().index;
          const scope = scopeId === 'all' ? null : after.foldersById.get(scopeId);
          const emptyInScope = findEmptyFolders(after).filter(
            (f) =>
              affectedSourceFolders.has(f.id) &&
              (!scope || f.path.startsWith(`${scope.path}/`)),
          );
          const remaining = emptyInScope
            .filter((f) => f.path !== aiRoot && f.path !== AI_ROOT_LEGACY && !f.path.startsWith(`${aiRoot}/`) && !f.path.startsWith(`${AI_ROOT_LEGACY}/`))
            .map((f) => f.id);
          await pushAudit({ at: Date.now(), action: 'organize', count: moved, summary: t('AI 整理：移动 {v0} 条书签', { v0: moved }) });
          setRows(null);
          setTaxonomy(null);
          clearTurns();
          setPendingDeletes(remaining);
          if (remaining.length > 0) {
            pushToast(t('已分配 {v0} 条书签；有 {v1} 个空目录，要清理吗？', { v0: moved, v1: remaining.length }), {
              label: t('清理'),
              run: () => cleanupEmptyFolders(remaining),
            });
          } else {
            pushToast(t('已分配 {v0} 条书签', { v0: moved }));
          }
        })()
          .catch((err) => {
            pushToast(t('失败：') + (err instanceof Error ? err.message : String(err)));
          })
          .finally(() => setApplyProgress(null));
      },
      true,
    );
  };

  function sourceFoldersToEmpty(): number {
    const source = new Set<string>();
    for (const row of rows ?? []) {
      for (const id of row.bookmarkIds) {
        const b = index.bookmarksById.get(id);
        if (!b) continue;
        let folder = index.foldersById.get(b.folderId);
        while (folder && folder.depth >= 1) {
          source.add(folder.id);
          folder = folder.parentId ? index.foldersById.get(folder.parentId) : undefined;
        }
      }
    }
    return source.size;
  }

  const cleanupEmptyFolders = (ids: string[]) => {
    if (ids.length === 0) return;
    askConfirm(
      t('清理 {v0} 个空目录？执行前会自动创建恢复点，可撤销。', { v0: ids.length }),
      () => {
        void (async () => {
          await snapshotBeforeChange('清理空目录前');
          const after = useAppStore.getState().index;
          const result = await deleteFolderTreesWithRecord(after, ids);
          for (const delRec of result.records) {
            await pushOp(delRec);
            await pushAudit({ at: Date.now(), action: 'delete', count: delRec.affected.length, summary: delRec.summary });
          }
          if (result.deleted > 0) await reload();
          setPendingDeletes(null);
          pushToast(t('已清理 {v0} 个空目录', { v0: result.deleted }), undefined, t('已自动创建恢复点，可在「备份与恢复」还原'));
        })();
      },
      false,
      {
        bullets: [t('只删除当前已移空的源目录，不动书签'), t('执行前自动创建恢复点，可撤销')],
      },
    );
  };

  const scopeCard = (
    <Section title={t('整理范围')}>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input !min-h-9 max-w-60 text-sm"
          aria-label={t('整理范围')}
          value={scopeId}
          disabled={busy || !!applyProgress}
          onChange={(e) => setScopeId(e.target.value)}
        >
          <option value="all">{t('全部书签（{v0} 条）', { v0: index.bookmarks.length })}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.path}{t('（{v0} 条）', { v0: scopeCounts.get(f.id) ?? 0 })}</option>
          ))}
        </select>
        {aiReady ? (
          <button type="button" className="btn btn-primary" disabled={busy || !!applyProgress} onClick={() => void propose()}>
            <Sparkles size={14} strokeWidth={1.75} aria-hidden />
            {busy ? t('AI 正在整理…') : t('让 AI 提出分类方案')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => setRoute('ai')}>
            {t('去 AI 助手')}</button>
        )}
        {busy && (
          <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
            {t('取消')}</button>
        )}
        {progress && <span className="text-xs text-[var(--text-3)]">{progress}</span>}
        <span className="ml-auto text-xs text-[var(--text-3)]">
          {t('{v0} 条参与（内网地址不发送）', { v0: scopeBookmarks.length })}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-3)]">{t('一级分类数量')}</span>
          <select
            className="input !min-h-9 max-w-28 text-xs"
            aria-label={t('一级分类数量')}
            value={rootCount === null ? 'auto' : String(rootCount)}
            disabled={busy || !!applyProgress}
            onChange={(e) => setRootCount(e.target.value === 'auto' ? null : Number(e.target.value))}
          >
            <option value="auto">{t('自动（系统决定）')}</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {t('{v0} 个', { v0: n })}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-3)]">{t('分类层级')}</span>
          <TabStrip label={t('分类层级')}>
            {([1, 2, 3] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={generatedDepth === d}
                disabled={busy || !!applyProgress}
                onClick={() => setGeneratedDepth(d)}
                title={d === 1 ? t('只分大类') : d === 2 ? t('大类 + 小类') : t('大类 + 小类 + 细分')}
              >
                {d === 1 ? t('一级') : d === 2 ? t('二级') : t('三级')}
              </button>
            ))}
          </TabStrip>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-3)]">{t('思考强度')}</span>
          <TabStrip label={t('思考强度')}>
            {REASONING_EFFORTS.map((e) => (
              <button
                key={e}
                type="button"
                role="tab"
                aria-selected={(settings.ai.reasoningEffort ?? 'low') === e}
                disabled={busy || !!applyProgress}
                onClick={() =>
                  void updateSettings((cur) => ({
                    ...cur,
                    ai: { ...cur.ai, reasoningEffort: e as ReasoningEffort },
                  }))
                }
              >
                {e === 'low' ? t('低') : e === 'medium' ? t('中') : t('高')}
              </button>
            ))}
          </TabStrip>
        </div>
        <span className="text-xs text-[var(--text-3)]" title={t('按字符粗估（中文 1 字≈1 token，英文 4 字符≈1 token）')}>
          {t('指令约 {v0} + 书签 {v1} 条约 {v2} = 共 {v3} tokens', {
            v0: tokenInfo.instruction.toLocaleString(),
            v1: tokenInfo.bookmarks,
            v2: tokenInfo.content.toLocaleString(),
            v3: tokenInfo.total.toLocaleString(),
          })}
          {tooBig ? t('，分 {v0} 批发送', { v0: batches }) : t('，一次发送')}
        </span>
      </div>
    </Section>
  );

  return (
    <div className="page">
      <PageHeader title={t('智能整理')} subtitle={t('让 AI 按主题给出分类方案，确认后才移动书签')} />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />
        {applyProgress && (
          <BatchProgress done={applyProgress.done} total={applyProgress.total} label={t('正在移动书签')} />
        )}
        {scopeCard}

        {rows && (
          <Section
            title={t('分类方案预览')}
            action={
              <>
                <button type="button" className="btn btn-sm" disabled={!!applyProgress} onClick={resetPlan}>
                  {t('放弃')}</button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy || !!applyProgress || coverage.classified === 0}
                  onClick={apply}
                >
                  {t('确认并整理')}</button>
              </>
            }
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-ok shrink-0">{t('已归类 {v0} / {v1}', { v0: coverage.classified, v1: scopeBookmarks.length })}</span>
                {coverage.unclassified.length > 0 && (
                  <button
                    type="button"
                    className="badge shrink-0"
                    style={{ color: 'var(--warn)', border: '1px solid var(--amber)' }}
                    onClick={() => setShowUncovered((v) => !v)}
                  >
                    {t('未归类 {v0} 条', { v0: coverage.unclassified.length })} {showUncovered ? t('收起') : t('查看')}
                  </button>
                )}
                <input
                  className="input ml-auto min-w-0 flex-1 basis-48 py-1 text-xs min-h-9 sm:min-h-[30px] sm:max-w-sm sm:py-1"
                  aria-label={t('调整要求')}
                  placeholder={t('不满意？输入调整要求，例如：把设计合并到工具')}
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && refineText.trim() && !busy) void refine();
                  }}
                />
                <button type="button" className="btn btn-sm shrink-0" disabled={busy || !!applyProgress || !refineText.trim()} onClick={() => void refine()}>
                  {busy ? t('调整中…') : t('让 AI 调整')}
                </button>
              </div>
              {showUncovered && uncovered.length > 0 && (
                <div className="panel max-h-40 overflow-auto p-2 text-xs">
                  {uncovered.slice(0, 50).map((b) => (
                    <div key={b.id} className="truncate py-0.5">
                      {b.title || b.url}
                    </div>
                  ))}
                  {uncovered.length > 50 && <div className="text-[var(--text-3)]">{t('…另有 {v0} 条', { v0: uncovered.length - 50 })}</div>}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                <div className="panel p-2">
                  <div className="mb-1 flex items-center justify-between px-2 py-1 text-xs text-[var(--text-3)]">
                    <span>{t('分类结构（{v0} 个）', { v0: rowStats.folders })}</span>
                    <span>{t('点分类看明细')}</span>
                  </div>
                  <div className="max-h-[360px] space-y-1 overflow-auto pr-1">
                    {(showAll ? groupedPreview : groupedPreview.slice(0, 20)).map((g) => (
                      <div key={g.root}>
                        <div
                          className={`group flex items-center gap-1 rounded-md ${dragRowPath === g.root ? 'opacity-50' : ''}`}
                          onDragOver={(e) => overRow(e, g.root)}
                          onDragLeave={(e) => leaveRow(e, g.root)}
                          onDrop={(e) => dropRow(e, g.root)}
                          style={rowDrop?.path === g.root ? { boxShadow: dropShadow(rowDrop.after) } : undefined}
                        >
                          <span
                            role="button"
                            tabIndex={0}
                            draggable
                            className="icon-btn !h-6 !w-6 hidden shrink-0 cursor-grab active:cursor-grabbing sm:inline-flex"
                            aria-label={t('拖动调整顺序')}
                            title={t('拖动调整顺序')}
                            onDragStart={(e) => startRowDrag(e, g.root)}
                            onDragEnd={clearRowDrag}
                            onKeyDown={(e) => {
                              if (!rows || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                              e.preventDefault();
                              setRows(movePlanRow(rows, g.root, e.key === 'ArrowUp' ? -1 : 1));
                            }}
                          >
                            <GripVertical size={13} aria-hidden />
                          </span>
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-[var(--sub)]"
                            style={{
                              background: activePath === g.root ? 'var(--accent-soft)' : undefined,
                              color: activePath?.startsWith(g.root) ? 'var(--accent-ink)' : 'var(--text)',
                            }}
                            onClick={() => setSelectedPath(g.rows[0]?.path ?? g.root)}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-semibold">{g.root}</span>
                              {g.children > 0 && <span className="shrink-0 text-[10px] text-[var(--text-3)]">{t('{v0} 个子类', { v0: g.children })}</span>}
                            </span>
                            <span className="shrink-0 tabular-nums text-xs text-[var(--text-3)]">{g.count}</span>
                          </button>
                          <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100 sm:hidden">
                            <button
                              type="button"
                              className="icon-btn !h-6 !w-6"
                              aria-label={t('上移 {v0}', { v0: g.root })}
                              title={t('上移')}
                              onClick={() => rows && setRows(movePlanRow(rows, g.root, -1))}
                            >
                              <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="icon-btn !h-6 !w-6"
                              aria-label={t('下移 {v0}', { v0: g.root })}
                              title={t('下移')}
                              onClick={() => rows && setRows(movePlanRow(rows, g.root, 1))}
                            >
                              <ArrowDown size={12} strokeWidth={1.75} aria-hidden />
                            </button>
                          </span>
                        </div>
                        <div className="ml-3 border-l pl-2" style={{ borderColor: 'var(--border)' }}>
                          {g.rows.map((r) => (
                            <div
                              key={r.path}
                              className={`group flex items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-[var(--sub)] ${dragRowPath === r.path ? 'opacity-50' : ''}`}
                              onDragOver={(e) => overRow(e, r.path)}
                              onDragLeave={(e) => leaveRow(e, r.path)}
                              onDrop={(e) => dropRow(e, r.path)}
                              style={{
                                background: activePath === r.path ? 'var(--sub)' : undefined,
                                borderLeft: activePath === r.path ? '2px solid var(--accent)' : '2px solid transparent',
                                ...(rowDrop?.path === r.path ? { boxShadow: dropShadow(rowDrop.after) } : {}),
                              }}
                            >
                              {editingPath !== r.path && (
                                <span
                                  role="button"
                                  tabIndex={0}
                                  draggable
                                  className="icon-btn !h-6 !w-6 hidden shrink-0 cursor-grab active:cursor-grabbing sm:inline-flex"
                                  aria-label={t('拖动调整顺序')}
                                  title={t('拖动调整顺序')}
                                  onDragStart={(e) => startRowDrag(e, r.path)}
                                  onDragEnd={clearRowDrag}
                                  onKeyDown={(e) => {
                                    if (!rows || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                                    e.preventDefault();
                                    setRows(movePlanRow(rows, r.path, e.key === 'ArrowUp' ? -1 : 1));
                                  }}
                                >
                                  <GripVertical size={13} aria-hidden />
                                </span>
                              )}
                              {editingPath === r.path ? (
                                <>
                                  <input
                                    className="input !min-h-7 !py-0.5 max-w-36 text-xs"
                                    aria-label={t('分类名称')}
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    autoFocus
                                  />
                                  <button
                                    type="button"
                                    className="btn btn-sm !min-h-7 !px-1.5"
                                    onClick={() => {
                                      if (!rows) return;
                                      setRows(renamePlanPath(rows, r.path, editName));
                                      setEditingPath(null);
                                    }}
                                  >
                                    {t('保存')}</button>
                                  <button type="button" className="btn btn-sm !min-h-7 !px-1.5" onClick={() => setEditingPath(null)}>
                                    {t('取消')}</button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="min-w-0 flex-1 truncate text-left"
                                    title={r.path}
                                    onClick={() => setSelectedPath(r.path)}
                                  >
                                    {r.path === g.root ? t('（直接放在大类）') : r.path.slice(g.root.length + 1)}
                                  </button>
                                  <span className="shrink-0 tabular-nums text-[var(--text-3)]">{r.bookmarkIds.length}</span>
                                  <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 sm:hidden">
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={t('上移 {v0}', { v0: r.path })}
                                      title={t('上移')}
                                      onClick={() => rows && setRows(movePlanRow(rows, r.path, -1))}
                                    >
                                      <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={t('下移 {v0}', { v0: r.path })}
                                      title={t('下移')}
                                      onClick={() => rows && setRows(movePlanRow(rows, r.path, 1))}
                                    >
                                      <ArrowDown size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={t('重命名 {v0}', { v0: r.path })}
                                      title={t('重命名')}
                                      onClick={() => {
                                        setEditingPath(r.path);
                                        setEditName(r.path.split('/').pop() ?? '');
                                      }}
                                    >
                                      <Pencil size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={t('合并 {v0}', { v0: r.path })}
                                      title={t('合并到其他分类')}
                                      onClick={() => {
                                        setMergeFrom(r.path);
                                        setMergeTarget('');
                                      }}
                                    >
                                      <Merge size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={t('删除 {v0}', { v0: r.path })}
                                      title={t('删除这个分类')}
                                      onClick={() => rows && setRows(removePlanPath(rows, r.path))}
                                    >
                                      <Trash2 size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                  </span>
                                </>
                              )}
                              {mergeFrom === r.path && (
                                <div className="flex w-full items-center gap-1 pt-1">
                                  <select className="input !min-h-7 max-w-36 text-xs" aria-label={t('选择目标分类')} value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)}>
                                    <option value="">{t('选择目标分类')}</option>
                                    {viewRows
                                      .filter((x) => x.path !== r.path)
                                      .map((x) => (
                                        <option key={x.path} value={x.path}>
                                          {x.path}
                                        </option>
                                      ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="btn btn-sm !min-h-7 !px-1.5"
                                    disabled={!mergeTarget}
                                    onClick={() => {
                                      if (!rows) return;
                                      setRows(mergePlanPath(rows, r.path, mergeTarget));
                                      setMergeFrom(null);
                                    }}
                                  >
                                    {t('合并')}</button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  {!showAll && groupedPreview.length > 20 && (
                    <button type="button" className="btn btn-sm mt-1 w-full" onClick={() => setShowAll(true)}>
                      {t('显示全部 {v0} 个分类', { v0: groupedPreview.length })}</button>
                  )}
                </div>
                <div className="panel p-2">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-xs">
                    <span className="min-w-0 truncate">
                      <span className="text-[var(--text-3)]">{t('将放入')}{' '}</span>
                      <span className="font-medium text-[var(--text)]">{activePath ? t('AI 整理/{v0}', { v0: activePath }) : t('选择左侧分类查看书签')}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text-3)]">{tn(selectedBookmarks.length, '{v0} 条')}</span>
                  </div>
                  <div className="max-h-[360px] space-y-0.5 overflow-auto">
                    {selectedBookmarks.map((b) => (
                      <div
                        key={b.id}
                        className={`group flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-[var(--sub)] ${dragBookmarkId === b.id ? 'opacity-50' : ''}`}
                        onDragOver={(e) => overBm(e, b.id)}
                        onDragLeave={(e) => leaveBm(e, b.id)}
                        onDrop={(e) => dropBm(e, b.id)}
                        style={bmDrop?.id === b.id ? { boxShadow: dropShadow(bmDrop.after) } : undefined}
                      >
                        <span
                          role="button"
                          tabIndex={0}
                          draggable
                          className="icon-btn !h-6 !w-6 hidden shrink-0 cursor-grab active:cursor-grabbing sm:inline-flex"
                          aria-label={t('拖动调整顺序')}
                          title={t('拖动调整顺序')}
                          onDragStart={(e) => startBmDrag(e, b.id, activePath ?? '')}
                          onDragEnd={clearBmDrag}
                          onKeyDown={(e) => {
                            if (!rows || !activePath || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
                            e.preventDefault();
                            setRows(movePlanBookmarkOrder(rows, activePath, b.id, e.key === 'ArrowUp' ? -1 : 1));
                          }}
                        >
                          <GripVertical size={13} aria-hidden />
                        </span>
                        <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 sm:hidden">
                          <button
                            type="button"
                            className="icon-btn !h-6 !w-6"
                            aria-label={t('上移书签 {v0}', { v0: b.title || b.url })}
                            title={t('上移')}
                            onClick={() => rows && activePath && setRows(movePlanBookmarkOrder(rows, activePath, b.id, -1))}
                          >
                            <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="icon-btn !h-6 !w-6"
                            aria-label={t('下移书签 {v0}', { v0: b.title || b.url })}
                            title={t('下移')}
                            onClick={() => rows && activePath && setRows(movePlanBookmarkOrder(rows, activePath, b.id, 1))}
                          >
                            <ArrowDown size={12} strokeWidth={1.75} aria-hidden />
                          </button>
                        </span>
                        <Favicon url={b.url} size={14} />
                        <span className="min-w-0 flex-1 truncate">{b.title || b.url}</span>
                        <span className="hidden shrink-0 max-w-32 truncate text-[var(--text-3)] sm:block">
                          {hostOf(b.url)}
                        </span>
                        <select
                          className="input !min-h-6 !w-24 shrink-0 !px-1 !text-[11px] opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                          aria-label={t('把 {v0} 移到其他分类', { v0: b.title || b.url })}
                          value={activePath ?? ''}
                          onChange={(e) => rows && setRows(movePlanBookmark(rows, b.id, e.target.value))}
                        >
                          {allPaths.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                    {selectedBookmarks.length === 0 && (
                      <div className="px-2 py-6 text-center text-xs text-[var(--text-3)]">{t('这个分类下还没有书签')}</div>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                <span className="text-[var(--text-3)]">
                  {t('共 {v0} 个分类，{v1} 条书签', { v0: rowStats.folders, v1: rowStats.bookmarks })}</span>
                <span className="text-[var(--text-3)]">{t('AI 整理目录')}</span>
                <TabStrip label={t('AI 整理目录策略')}>
                  <button type="button" role="tab" aria-selected={aiRootAction === 'new'} onClick={() => setAiRootAction('new')}>
                    {t('新建「{v0}」（如已存在则建「{v0} 2」）', { v0: aiRoot })}
                  </button>
                  <button type="button" role="tab" aria-selected={aiRootAction === 'merge'} onClick={() => setAiRootAction('merge')}>
                    {t('合并到已有「{v0}」', { v0: aiRoot })}
                  </button>
                </TabStrip>
              </div>
            </div>
          </Section>
        )}

        {pendingDeletes && pendingDeletes.length > 0 && (
          <Section
            title={t('清理空目录')}
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={() => setPendingDeletes(null)}>
                  {t('先不清理')}</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => cleanupEmptyFolders(pendingDeletes)}>
                  {t('清理 {v0} 个空目录', { v0: pendingDeletes.length })}</button>
              </>
            }
          >
            <p className="text-xs text-[var(--text-3)]">
              {t('整理后被移空的源目录，清理后可撤销。也可以稍后在「文件夹」页处理。')}</p>
          </Section>
        )}

        {turns.length > 0 && (
          <Section title={t('AI 对话过程')}>
            <details className="panel">
              <summary className="flex cursor-pointer select-none flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-[var(--text-3)]">
                <span>{t('AI 对话过程 · {v0} 轮（点开查看）', { v0: turns.length })}</span>
                <span className="flex items-center gap-2">
                  <span
                    className="rounded px-1.5 py-0.5"
                    style={{
                      background: settings.ai.privacy ? 'var(--ok-soft)' : 'var(--amber-soft)',
                      color: settings.ai.privacy ? 'var(--ok)' : 'var(--warn)',
                    }}
                  >
                    {settings.ai.privacy ? t('已脱敏（去掉参数和锚点）') : t('未脱敏：包含完整网址')}
                  </span>
                  <span>{t('仅本机显示')}</span>
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={(e) => {
                      e.preventDefault();
                      void navigator.clipboard?.writeText(turnText(turns)).then(
                        () => pushToast(t('已复制对话过程')),
                        () => pushToast(t('复制失败，请手动选择文本')),
                      );
                    }}
                  >
                    {t('复制')}</button>
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={(e) => {
                      e.preventDefault();
                      downloadText(`ai-organize-${Date.now()}.txt`, turnText(turns));
                    }}
                  >
                    {t('导出')}</button>
                </span>
              </summary>
              <div className="space-y-1.5 p-3 pt-1">
                {turns.map((turn, i) => (
                  <div key={i} className="space-y-1.5 border-t pt-2 text-[11px] leading-5" style={{ borderColor: 'var(--border)' }}>
                    <div className="font-medium text-[var(--text-2)]">{t('第 {v0} 轮', { v0: i + 1 })}</div>
                    <div>
                      <div className="flex items-center justify-between text-[var(--text-3)]">
                        <span>{t('发给 AI（提示词）')}</span>
                        <button
                          type="button"
                          className="underline underline-offset-2"
                          onClick={() => setShowFullPrompt((v) => !v)}
                        >
                          {showFullPrompt ? t('收起完整提示词') : t('查看完整提示词')}
                        </button>
                      </div>
                      <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                        {showFullPrompt ? turn.prompt : summarizePrompt(turn.prompt)}
                      </pre>
                    </div>
                    {turn.reply !== undefined && (
                      <div>
                        <div className="flex items-center justify-between text-[var(--text-3)]">
                          <span>{t('AI 返回')}</span>
                          {busy && turn.reply.length === 0 ? null : <span className="tabular-nums">{t('{v0} 字', { v0: turn.reply.length })}</span>}
                        </div>
                        <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                          {turn.reply || '…'}
                        </pre>
                      </div>
                    )}
                    {turn.reply === undefined && !turn.error && (
                      <div className="text-[var(--text-3)]">{busy ? t('等待 AI 返回…') : t('未收到返回')}</div>
                    )}
                    {turn.error && <div style={{ color: 'var(--danger)' }}>{t('失败：')}{turn.error}</div>}
                    {turn.summary && <div className="text-[var(--text-3)]">{turn.summary}</div>}
                  </div>
                ))}
              </div>
            </details>
          </Section>
        )}
      </ThreeState>
    </div>
  );
}

function flattenPlan(nodes: TaxonomyNode[]): PlanRow[] {
  const out: PlanRow[] = [];
  const walk = (list: TaxonomyNode[], parent: string) => {
    for (const n of list) {
      const path = parent ? `${parent}/${n.name}` : n.name;
      if (n.bookmarkIds.length > 0) out.push({ path, bookmarkIds: [...n.bookmarkIds] });
      walk(n.children, path);
    }
  };
  walk(nodes, '');
  return out;
}

function countRows(rows: PlanRow[]): { folders: number; bookmarks: number } {
  const paths = new Set<string>();
  const ids = new Set<string>();
  for (const r of rows) {
    paths.add(r.path);
    for (const id of r.bookmarkIds) ids.add(id);
  }
  return { folders: paths.size, bookmarks: ids.size };
}

function summarizePrompt(prompt: string): string {
  const lines = prompt.split('\n');
  const head = lines.slice(0, 4).join('\n');
  const bookmarkCount = Math.max(0, lines.length - 5);
  return t('{v0} …（共 {v1} 行书签清单，点「查看完整提示词」展开）', { v0: head, v1: bookmarkCount });
}
