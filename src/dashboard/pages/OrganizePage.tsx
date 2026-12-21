import { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Merge, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore, type OrganizeTurn } from '../store/ui';
import { REASONING_EFFORTS, callChat, type ReasoningEffort } from '../../core/ai/providers';
import {
  allFolderPaths,
  buildAssignPrompt,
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
  renamePlanPath,
  sampleForTaxonomy,
  ORGANIZE_BATCH_SIZE,
  ORGANIZE_TOKEN_BUDGET,
  type PlanRow,
  type TaxonomyNode,
} from '../../core/organize';
import { bookmarksInFolder } from '../../core/bookmarks-view';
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

const AI_ROOT = 'AI 整理';

function turnText(turns: OrganizeTurn[]): string {
  return turns
    .map((t, i) => {
      const parts = [`第 ${i + 1} 轮`, '【发给 AI】', t.prompt];
      if (t.reply !== undefined) parts.push('【AI 返回】', t.reply || '（空）');
      if (t.error) parts.push(`【失败】${t.error}`);
      if (t.summary) parts.push(`【结果】${t.summary}`);
      return parts.join('\n');
    })
    .join('\n\n');
}

export function OrganizePage() {
  const index = useAppStore((s) => s.index);
  const settings = useAppStore((s) => s.settings);
  const pushOp = useAppStore((s) => s.pushOp);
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
  const taxonomy = draft.taxonomy as TaxonomyNode[] | null;
  const setTaxonomy = (v: TaxonomyNode[] | null) => setDraft({ taxonomy: v });
  const rows = draft.rows;
  const setRows = (v: PlanRow[] | null | ((prev: PlanRow[] | null) => PlanRow[] | null)) =>
    setDraft({ rows: typeof v === 'function' ? v(draft.rows) : v });
  const aiRootAction = draft.aiRootAction;
  const setAiRootAction = (v: 'new' | 'merge') => setDraft({ aiRootAction: v });
  const pendingDeletes = draft.pendingDeletes;
  const setPendingDeletes = (v: string[] | null) => setDraft({ pendingDeletes: v });
  const [busy, setBusy] = useState(false);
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
  const aiReady = isAiReady(settings);
  const abortRef = useRef<AbortController | null>(null);

  const folders = useMemo(() => index.folders.filter((f) => f.depth <= 1), [index]);
  const scopeBookmarks = useMemo(
    () => bookmarksInFolder(index, scopeId === 'all' ? null : scopeId),
    [index, scopeId],
  );

  const fullPrompt = useMemo(
    () => buildOrganizePrompt(scopeBookmarks, settings.ai.privacy, generatedDepth),
    [scopeBookmarks, settings.ai.privacy, generatedDepth],
  );
  const tokenInfo = useMemo(() => breakdownPromptTokens(fullPrompt), [fullPrompt]);
  const fullTokens = tokenInfo.total;
  const batches = Math.ceil(fullTokens / ORGANIZE_TOKEN_BUDGET);
  const tooBig = fullTokens > ORGANIZE_TOKEN_BUDGET;

  const bookmarksById = useMemo(() => index.bookmarksById, [index]);
  const viewRows = rows ?? [];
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
    clearTurns();
  };

  const propose = async () => {
    if (!(await ensureAiReady(settings, pushToast))) return;
    if (scopeBookmarks.length === 0) {
      pushToast('整理范围内没有书签');
      return;
    }
    setBusy(true);
    setProgress(null);
    setPendingDeletes(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const depth = generatedDepth;
    try {
      if (!tooBig) {
        const prompt = fullPrompt;
        const turn = pushTurn({ prompt, reply: '' });
        const content = await callChat(settings.ai, prompt, controller.signal, (chunk) =>
          appendTurnRef.current(turn, chunk),
        );
        const allowed = new Set(scopeBookmarks.map((b) => b.id));
        const nodes = parseTaxonomy(content, allowed, depth);
        if (nodes.length === 0) {
          patchTurn(turn, { reply: content, summary: '没有解析出可用分类' });
          pushToast('AI 没有返回可用的分类方案');
          return;
        }
        const plan = flattenPlan(nodes);
        const filled = fillUnassigned(plan, scopeBookmarks);
        const counts = countRows(filled);
        patchTurn(turn, {
          reply: content,
          summary: `解析出 ${counts.folders} 个分类，覆盖 ${counts.bookmarks} 条书签；未归类已按分类名兜底，归入「其他」${filled.some((r) => r.path === '其他') ? '（有）' : ''}`,
        });
        setTaxonomy(nodes);
        setRows(filled);
      } else {
        // 两阶段：先抽样定分类树，再分批分配
        const sample = sampleForTaxonomy(scopeBookmarks);
        const taxPrompt = buildTaxonomyPrompt(sample, settings.ai.privacy, depth);
        const taxTurn = pushTurn({ prompt: taxPrompt, reply: '' });
        const taxContent = await callChat(settings.ai, taxPrompt, controller.signal, (chunk) =>
          appendTurnRef.current(taxTurn, chunk),
        );
        const nodes = parseTaxonomy(taxContent, new Set(), depth);
        if (nodes.length === 0) {
          patchTurn(taxTurn, { reply: taxContent, summary: '没有解析出可用分类树' });
          pushToast('AI 没有返回可用的分类方案');
          return;
        }
        const paths = allFolderPaths(nodes);
        patchTurn(taxTurn, { reply: taxContent, summary: `设计出 ${paths.length} 个分类路径（抽样 ${sample.length} 条）` });
        setTaxonomy(nodes);
        const allowed = new Set(scopeBookmarks.map((b) => b.id));
        const assignments: Record<string, string> = {};
        for (let i = 0; i < scopeBookmarks.length; i += ORGANIZE_BATCH_SIZE) {
          if (controller.signal.aborted) break;
          const batch = scopeBookmarks.slice(i, i + ORGANIZE_BATCH_SIZE);
          setProgress(`分配中 ${Math.min(scopeBookmarks.length, i + ORGANIZE_BATCH_SIZE)}/${scopeBookmarks.length}`);
          const assignPrompt = buildAssignPrompt(batch, paths, settings.ai.privacy);
          const assignTurn = pushTurn({ prompt: assignPrompt, reply: '' });
          const content = await callChat(settings.ai, assignPrompt, controller.signal, (chunk) =>
            appendTurnRef.current(assignTurn, chunk),
          );
          const part = parseAssignments(content, allowed, new Set(paths));
          Object.assign(assignments, part);
          patchTurn(assignTurn, { reply: content, summary: `本批分配 ${Object.keys(part).length} 条` });
        }
        if (controller.signal.aborted) {
          pushToast('已取消');
          return;
        }
        const plan = planFromAssignments(nodes, assignments);
        const filled = fillUnassigned(plan, scopeBookmarks);
        setRows(filled);
        setProgress(null);
      }
    } catch (err) {
      const e = err as { name?: string; message?: string };
      const message = e.message ?? String(err);
      if (e.name === 'AbortError') {
        pushTurn({ prompt: '（已取消）', error: '已取消' });
        pushToast('已取消');
      } else {
        pushToast(`生成分类失败：${message}`);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  };

  const refine = async () => {
    if (!rows || !refineText.trim()) return;
    if (!(await ensureAiReady(settings, pushToast))) return;
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const paths = allFolderPaths(taxonomy ?? []);
    const prompt = [
      '当前分类方案：',
      JSON.stringify(rows),
      `分类路径：${paths.join('；')}`,
      `请按用户要求调整（只调整分类结构，最多 ${generatedDepth} 层，不要新增书签 id）：${refineText}`,
      '只输出调整后的 JSON：{"folders":[{"name":"分类","children":[],"bookmarkIds":["id"]}]}，不要输出其他内容。',
    ].join('\n');
    const turn = pushTurn({ prompt, reply: '' });
    try {
      const content = await callChat(settings.ai, prompt, controller.signal, (chunk) =>
        appendTurnRef.current(turn, chunk),
      );
      const allowed = new Set(scopeBookmarks.map((b) => b.id));
      const nodes = parseTaxonomy(content, allowed, generatedDepth);
      if (nodes.length === 0) {
        patchTurn(turn, { reply: content, summary: '没有解析出可用方案' });
        pushToast('AI 没有返回可用方案，换个说法试试');
        return;
      }
      const next = fillUnassigned(flattenPlan(nodes), scopeBookmarks);
      const counts = countRows(next);
      patchTurn(turn, { reply: content, summary: `调整后 ${counts.folders} 个分类，${counts.bookmarks} 条书签` });
      setTaxonomy(nodes);
      setRows(next);
      setRefineText('');
      pushToast('方案已更新');
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        patchTurn(turn, { error: '已取消' });
        pushToast('已取消');
      } else {
        const message = e.message ?? String(err);
        patchTurn(turn, { error: message });
        pushToast(`调整失败：${message}`);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const apply = () => {
    if (!rows) return;
    const counts = countRows(rows);
    if (counts.bookmarks === 0) {
      pushToast('方案里还没有书签，先调整方案');
      return;
    }
    const removable = sourceFoldersToEmpty(null);
    const dirText =
      aiRootAction === 'merge'
        ? `并入已有的「${AI_ROOT}」目录（同名子目录会合并，原有书签留在原处）`
        : `新建「${AI_ROOT}」目录（已存在则自动编号）`;
    const cleanText = removable > 0 ? `；整理后约有 ${removable} 个源目录会被移空，稍后单独确认是否清理` : '';
    askConfirm(
      `把 ${counts.bookmarks} 条书签分到 ${counts.folders} 个分类里，${dirText}？执行前会自动创建恢复点${cleanText}。`,
      () => {
        void (async () => {
          await snapshotBeforeChange();
          const barId = await firstRootFolderId();
          let rootId: string;
          if (aiRootAction === 'merge') {
            rootId = (await findChildFolder(barId, AI_ROOT)) ?? (await findOrCreateFolder(barId, AI_ROOT));
          } else {
            const existing = await findChildFolder(barId, AI_ROOT);
            if (!existing) {
              rootId = await findOrCreateFolder(barId, AI_ROOT);
            } else {
              let n = 2;
              let name = `${AI_ROOT} ${n}`;
              while (await findChildFolder(barId, name)) {
                n++;
                name = `${AI_ROOT} ${n}`;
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
            const targets = index.bookmarks.filter((b) => row.bookmarkIds.includes(b.id));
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
            .filter((f) => f.path !== AI_ROOT && !f.path.startsWith(`${AI_ROOT}/`))
            .map((f) => f.id);
          await pushAudit({ at: Date.now(), action: 'organize', count: moved, summary: `AI 整理：移动 ${moved} 条书签` });
          setRows(null);
          setTaxonomy(null);
          clearTurns();
          setPendingDeletes(remaining);
          if (remaining.length > 0) {
            pushToast(`已分配 ${moved} 条书签；有 ${remaining.length} 个空目录，要清理吗？`, {
              label: '清理',
              run: () => void cleanupEmptyFolders(remaining),
            });
          } else {
            pushToast(`已分配 ${moved} 条书签`);
          }
        })();
      },
      true,
    );
  };

  function sourceFoldersToEmpty(indexAfter: typeof index | null): number {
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
    if (!indexAfter) return source.size;
    return findEmptyFolders(indexAfter).filter((f) => source.has(f.id)).length;
  }

  const cleanupEmptyFolders = async (ids: string[]) => {
    const after = useAppStore.getState().index;
    const result = await deleteFolderTreesWithRecord(after, ids);
    for (const delRec of result.records) {
      await pushOp(delRec);
      await pushAudit({ at: Date.now(), action: 'delete', count: delRec.affected.length, summary: delRec.summary });
    }
    if (result.deleted > 0) await reload();
    setPendingDeletes(null);
    pushToast(`已清理 ${result.deleted} 个空目录`);
  };

  const scopeCard = (
    <Section title="整理范围">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input !min-h-9 max-w-60 text-sm" value={scopeId} onChange={(e) => setScopeId(e.target.value)}>
          <option value="all">全部书签（{index.bookmarks.length} 条）</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.path}（{bookmarksInFolder(index, f.id).length} 条）
            </option>
          ))}
        </select>
        {aiReady ? (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void propose()}>
            <Sparkles size={14} strokeWidth={1.75} aria-hidden />
            {busy ? 'AI 正在整理…' : '让 AI 提出分类方案'}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => setRoute('ai')}>
            去 AI 助手
          </button>
        )}
        {busy && (
          <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
            取消
          </button>
        )}
        {progress && <span className="text-xs text-[var(--text-3)]">{progress}</span>}
        <span className="ml-auto text-xs text-[var(--text-3)]">
          {scopeBookmarks.length} 条参与（内网地址不发送）
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-3)]">分类层级</span>
          <div className="tab-strip" role="tablist" aria-label="分类层级">
            {([1, 2, 3] as const).map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                aria-selected={generatedDepth === d}
                disabled={busy}
                onClick={() => setGeneratedDepth(d)}
                title={d === 1 ? '只分大类' : d === 2 ? '大类 + 小类' : '大类 + 小类 + 细分'}
              >
                {d === 1 ? '一级' : d === 2 ? '二级' : '三级'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--text-3)]">思考强度</span>
          <div className="tab-strip" role="tablist" aria-label="思考强度">
            {REASONING_EFFORTS.map((e) => (
              <button
                key={e}
                type="button"
                role="tab"
                aria-selected={(settings.ai.reasoningEffort ?? 'low') === e}
                disabled={busy}
                onClick={() =>
                  void useAppStore
                    .getState()
                    .setSettings({ ...settings, ai: { ...settings.ai, reasoningEffort: e as ReasoningEffort } })
                }
              >
                {e === 'low' ? '低' : e === 'medium' ? '中' : '高'}
              </button>
            ))}
          </div>
        </div>
        <span className="text-xs text-[var(--text-3)]" title="按字符粗估（中文 1 字≈1 token，英文 4 字符≈1 token）">
          指令约 {tokenInfo.instruction.toLocaleString()} + 书签 {tokenInfo.bookmarks} 条约 {tokenInfo.content.toLocaleString()} = 共{' '}
          {tokenInfo.total.toLocaleString()} tokens
          {tooBig ? `，分 ${batches} 批发送` : '，一次发送'}
        </span>
      </div>
    </Section>
  );

  return (
    <div className="page">
      <PageHeader title="智能整理" subtitle="让 AI 按主题给出分类方案，确认后才移动书签" />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />
        {scopeCard}

        {rows && (
          <Section
            title="分类方案预览"
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={resetPlan}>
                  放弃
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy || coverage.classified === 0}
                  onClick={apply}
                >
                  确认并整理
                </button>
              </>
            }
          >
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-ok shrink-0">已归类 {coverage.classified} / {scopeBookmarks.length}</span>
                {coverage.unclassified.length > 0 && (
                  <button
                    type="button"
                    className="badge shrink-0"
                    style={{ color: 'var(--warn)', border: '1px solid var(--amber)' }}
                    onClick={() => setShowUncovered((v) => !v)}
                  >
                    未归类 {coverage.unclassified.length} 条 {showUncovered ? '收起' : '查看'}
                  </button>
                )}
                <input
                  className="input ml-auto !min-h-8 min-w-0 flex-1 basis-48 text-xs sm:max-w-sm"
                  placeholder="不满意？输入调整要求，例如：把设计合并到工具"
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && refineText.trim() && !busy) void refine();
                  }}
                />
                <button type="button" className="btn btn-sm shrink-0" disabled={busy || !refineText.trim()} onClick={() => void refine()}>
                  {busy ? '调整中…' : '让 AI 调整'}
                </button>
              </div>
              {showUncovered && uncovered.length > 0 && (
                <div className="panel max-h-40 overflow-auto p-2 text-xs">
                  {uncovered.slice(0, 50).map((b) => (
                    <div key={b.id} className="truncate py-0.5">
                      {b.title || b.url}
                    </div>
                  ))}
                  {uncovered.length > 50 && <div className="text-[var(--text-3)]">…另有 {uncovered.length - 50} 条</div>}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
                <div className="panel p-2">
                  <div className="mb-1 flex items-center justify-between px-2 py-1 text-xs text-[var(--text-3)]">
                    <span>分类结构（{countRows(viewRows).folders} 个）</span>
                    <span>点分类看明细</span>
                  </div>
                  <div className="max-h-[360px] space-y-1 overflow-auto pr-1">
                    {(showAll ? groupedPreview : groupedPreview.slice(0, 20)).map((g) => (
                      <div key={g.root}>
                        <div className="flex items-center gap-1">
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
                              {g.children > 0 && <span className="shrink-0 text-[10px] text-[var(--text-3)]">{g.children} 个子类</span>}
                            </span>
                            <span className="shrink-0 tabular-nums text-xs text-[var(--text-3)]">{g.count}</span>
                          </button>
                          <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                            <button
                              type="button"
                              className="icon-btn !h-6 !w-6"
                              aria-label={`上移 ${g.root}`}
                              title="上移"
                              onClick={() => rows && setRows(movePlanRow(rows, g.root, -1))}
                            >
                              <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                            </button>
                            <button
                              type="button"
                              className="icon-btn !h-6 !w-6"
                              aria-label={`下移 ${g.root}`}
                              title="下移"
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
                              className="group flex items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-[var(--sub)]"
                              style={{
                                background: activePath === r.path ? 'var(--sub)' : undefined,
                                borderLeft: activePath === r.path ? '2px solid var(--accent)' : '2px solid transparent',
                              }}
                            >
                              {editingPath === r.path ? (
                                <>
                                  <input
                                    className="input !min-h-7 !py-0.5 max-w-36 text-xs"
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
                                    保存
                                  </button>
                                  <button type="button" className="btn btn-sm !min-h-7 !px-1.5" onClick={() => setEditingPath(null)}>
                                    取消
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="min-w-0 flex-1 truncate text-left"
                                    title={r.path}
                                    onClick={() => setSelectedPath(r.path)}
                                  >
                                    {r.path === g.root ? '（直接放在大类）' : r.path.slice(g.root.length + 1)}
                                  </button>
                                  <span className="shrink-0 tabular-nums text-[var(--text-3)]">{r.bookmarkIds.length}</span>
                                  <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={`上移 ${r.path}`}
                                      title="上移"
                                      onClick={() => rows && setRows(movePlanRow(rows, r.path, -1))}
                                    >
                                      <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={`下移 ${r.path}`}
                                      title="下移"
                                      onClick={() => rows && setRows(movePlanRow(rows, r.path, 1))}
                                    >
                                      <ArrowDown size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                    <button
                                      type="button"
                                      className="icon-btn !h-6 !w-6"
                                      aria-label={`重命名 ${r.path}`}
                                      title="重命名"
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
                                      aria-label={`合并 ${r.path}`}
                                      title="合并到其他分类"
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
                                      aria-label={`删除 ${r.path}`}
                                      title="删除这个分类"
                                      onClick={() => rows && setRows(removePlanPath(rows, r.path))}
                                    >
                                      <Trash2 size={12} strokeWidth={1.75} aria-hidden />
                                    </button>
                                  </span>
                                </>
                              )}
                              {mergeFrom === r.path && (
                                <div className="flex w-full items-center gap-1 pt-1">
                                  <select className="input !min-h-7 max-w-36 text-xs" value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)}>
                                    <option value="">选择目标分类</option>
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
                                    合并
                                  </button>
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
                      显示全部 {groupedPreview.length} 个分类
                    </button>
                  )}
                </div>
                <div className="panel p-2">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-xs">
                    <span className="min-w-0 truncate">
                      <span className="text-[var(--text-3)]">将放入 </span>
                      <span className="font-medium text-[var(--text)]">{activePath ? `AI 整理/${activePath}` : '选择左侧分类查看书签'}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text-3)]">{selectedBookmarks.length} 条</span>
                  </div>
                  <div className="max-h-[360px] space-y-0.5 overflow-auto">
                    {selectedBookmarks.map((b) => (
                      <div key={b.id} className="group flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-[var(--sub)]">
                        <span className="flex shrink-0 items-center gap-0.5 opacity-0 hover-reveal transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                          <button
                            type="button"
                            className="icon-btn !h-6 !w-6"
                            aria-label={`上移书签 ${b.title || b.url}`}
                            title="上移"
                            onClick={() => rows && activePath && setRows(movePlanBookmarkOrder(rows, activePath, b.id, -1))}
                          >
                            <ArrowUp size={12} strokeWidth={1.75} aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="icon-btn !h-6 !w-6"
                            aria-label={`下移书签 ${b.title || b.url}`}
                            title="下移"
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
                          aria-label={`把 ${b.title || b.url} 移到其他分类`}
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
                      <div className="px-2 py-6 text-center text-xs text-[var(--text-3)]">这个分类下还没有书签</div>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs" style={{ borderColor: 'var(--border)' }}>
                <span className="text-[var(--text-3)]">
                  共 {countRows(viewRows).folders} 个分类，{countRows(viewRows).bookmarks} 条书签
                </span>
                <span className="text-[var(--text-3)]">AI 整理目录</span>
                <div className="tab-strip" role="tablist" aria-label="AI 整理目录策略">
                  <button type="button" role="tab" aria-selected={aiRootAction === 'new'} onClick={() => setAiRootAction('new')}>
                    新建「{AI_ROOT}」（如已存在则建「{AI_ROOT} 2」）
                  </button>
                  <button type="button" role="tab" aria-selected={aiRootAction === 'merge'} onClick={() => setAiRootAction('merge')}>
                    合并到已有「{AI_ROOT}」
                  </button>
                </div>
              </div>
            </div>
          </Section>
        )}

        {pendingDeletes && pendingDeletes.length > 0 && (
          <Section
            title="清理空目录"
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={() => setPendingDeletes(null)}>
                  先不清理
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void cleanupEmptyFolders(pendingDeletes)}>
                  清理 {pendingDeletes.length} 个空目录
                </button>
              </>
            }
          >
            <p className="text-xs text-[var(--text-3)]">
              整理后被移空的源目录，清理后可撤销。也可以稍后在「文件夹」页处理。
            </p>
          </Section>
        )}

        {turns.length > 0 && (
          <Section title="AI 对话过程">
            <details className="panel">
              <summary className="flex cursor-pointer select-none flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-[var(--text-3)]">
                <span>AI 对话过程 · {turns.length} 轮（点开查看）</span>
                <span className="flex items-center gap-2">
                  <span
                    className="rounded px-1.5 py-0.5"
                    style={{
                      background: settings.ai.privacy ? 'var(--ok-soft)' : 'var(--amber-soft)',
                      color: settings.ai.privacy ? 'var(--ok)' : 'var(--warn)',
                    }}
                  >
                    {settings.ai.privacy ? '已脱敏（去掉参数和锚点）' : '未脱敏：包含完整网址'}
                  </span>
                  <span>仅本机显示</span>
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={(e) => {
                      e.preventDefault();
                      void navigator.clipboard?.writeText(turnText(turns)).then(
                        () => pushToast('已复制对话过程'),
                        () => pushToast('复制失败，请手动选择文本'),
                      );
                    }}
                  >
                    复制
                  </button>
                  <button
                    type="button"
                    className="underline underline-offset-2"
                    onClick={(e) => {
                      e.preventDefault();
                      downloadText(`ai-organize-${Date.now()}.txt`, turnText(turns));
                    }}
                  >
                    导出
                  </button>
                </span>
              </summary>
              <div className="space-y-1.5 p-3 pt-1">
                {turns.map((turn, i) => (
                  <div key={i} className="space-y-1.5 border-t pt-2 text-[11px] leading-5" style={{ borderColor: 'var(--border)' }}>
                    <div className="font-medium text-[var(--text-2)]">第 {i + 1} 轮</div>
                    <div>
                      <div className="flex items-center justify-between text-[var(--text-3)]">
                        <span>发给 AI（提示词）</span>
                        <button
                          type="button"
                          className="underline underline-offset-2"
                          onClick={() => setShowFullPrompt((v) => !v)}
                        >
                          {showFullPrompt ? '收起完整提示词' : '查看完整提示词'}
                        </button>
                      </div>
                      <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                        {showFullPrompt ? turn.prompt : summarizePrompt(turn.prompt)}
                      </pre>
                    </div>
                    {turn.reply !== undefined && (
                      <div>
                        <div className="flex items-center justify-between text-[var(--text-3)]">
                          <span>AI 返回</span>
                          {busy && turn.reply.length === 0 ? null : <span className="tabular-nums">{turn.reply.length} 字</span>}
                        </div>
                        <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                          {turn.reply || '…'}
                        </pre>
                      </div>
                    )}
                    {turn.reply === undefined && !turn.error && (
                      <div className="text-[var(--text-3)]">{busy ? '等待 AI 返回…' : '未收到返回'}</div>
                    )}
                    {turn.error && <div style={{ color: 'var(--danger)' }}>失败：{turn.error}</div>}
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

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function summarizePrompt(prompt: string): string {
  const lines = prompt.split('\n');
  const head = lines.slice(0, 4).join('\n');
  const bookmarkCount = Math.max(0, lines.length - 5);
  return `${head}\n…（共 ${bookmarkCount} 行书签清单，点「查看完整提示词」展开）`;
}
