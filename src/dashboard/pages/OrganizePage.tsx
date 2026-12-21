import { useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { callChat } from '../../core/ai/providers';
import {
  buildOrganizePrompt,
  countTaxonomy,
  flattenTaxonomyPaths,
  parseTaxonomy,
  type TaxonomyNode,
} from '../../core/organize';
import { bookmarksInFolder } from '../../core/bookmarks-view';
import { ensureAiReady, isAiReady } from '../lib/permissions';
import { findOrCreateFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { deleteFolderTreesWithRecord, moveBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { findEmptyFolders } from '../../core/folder';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { ThreeState } from '../components/ThreeState';
import { AiNotice } from '../components/AiNotice';

interface ChatTurn {
  prompt: string;
  reply?: string;
  error?: string;
  summary?: string;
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
  const [scopeId, setScopeId] = useState<string>('all');
  const [depth, setDepth] = useState<1 | 2 | 3>(2);
  const [busy, setBusy] = useState(false);
  const [taxonomy, setTaxonomy] = useState<TaxonomyNode[] | null>(null);
  const [refineText, setRefineText] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const aiReady = isAiReady(settings);
  const abortRef = useRef<AbortController | null>(null);

  const folders = useMemo(() => index.folders.filter((f) => f.depth <= 1), [index]);
  const scopeBookmarks = useMemo(
    () => bookmarksInFolder(index, scopeId === 'all' ? null : scopeId),
    [index, scopeId],
  );

  const propose = async () => {
    if (!(await ensureAiReady(settings, pushToast))) return;
    if (scopeBookmarks.length === 0) {
      pushToast('整理范围内没有书签');
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const prompt = buildOrganizePrompt(scopeBookmarks, settings.ai.privacy, depth);
    const turnIndex = turns.length;
    setTurns([...turns, { prompt }]);
    const note = (patch: Partial<ChatTurn>) =>
      setTurns((prev) => prev.map((t, i) => (i === turnIndex ? { ...t, ...patch } : t)));
    try {
      const content = await callChat(settings.ai, prompt, controller.signal);
      const allowed = new Set(scopeBookmarks.map((b) => b.id));
      const nodes = parseTaxonomy(content, allowed, depth);
      if (nodes.length === 0) {
        note({ reply: content, summary: '没有解析出可用分类' });
        pushToast('AI 没有返回可用的分类方案');
        return;
      }
      const counts = countTaxonomy(nodes);
      note({ reply: content, summary: `解析出 ${counts.folders} 个分类，覆盖 ${counts.bookmarks} 条书签` });
      setTaxonomy(nodes);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        note({ error: '已取消' });
        pushToast('已取消');
      } else {
        const message = e.message ?? String(err);
        note({ error: message });
        pushToast(`生成分类失败：${message}`);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const refine = async () => {
    if (!taxonomy || !refineText.trim()) return;
    if (!(await ensureAiReady(settings, pushToast))) return;
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const prompt = [
      '这是当前的分类方案 JSON：',
      JSON.stringify(taxonomy),
      `请按用户要求调整（最多 ${depth} 层）：${refineText}`,
      '只输出调整后的 JSON：{"folders":[{"name":"分类","children":[],"bookmarkIds":["id"]}]}，不要输出其他内容。',
    ].join('\n');
    const turnIndex = turns.length;
    setTurns([...turns, { prompt }]);
    const note = (patch: Partial<ChatTurn>) =>
      setTurns((prev) => prev.map((t, i) => (i === turnIndex ? { ...t, ...patch } : t)));
    try {
      const allowed = new Set(scopeBookmarks.map((b) => b.id));
      const content = await callChat(settings.ai, prompt, controller.signal);
      const nodes = parseTaxonomy(content, allowed, depth);
      if (nodes.length === 0) {
        note({ reply: content, summary: '没有解析出可用分类' });
        pushToast('AI 没有返回可用方案，换个说法试试');
        return;
      }
      const counts = countTaxonomy(nodes);
      note({ reply: content, summary: `调整后 ${counts.folders} 个分类，覆盖 ${counts.bookmarks} 条书签` });
      setTaxonomy(nodes);
      setRefineText('');
      pushToast('方案已更新');
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') {
        note({ error: '已取消' });
        pushToast('已取消');
      } else {
        const message = e.message ?? String(err);
        note({ error: message });
        pushToast(`调整失败：${message}`);
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const apply = () => {
    if (!taxonomy) return;
    const paths = flattenTaxonomyPaths(taxonomy);
    const counts = countTaxonomy(taxonomy);
    askConfirm(`在书签栏下新建「AI 整理」目录，把 ${counts.bookmarks} 条书签分到 ${counts.folders} 个分类里？执行前会自动创建恢复点。`, () => {
      void (async () => {
        await snapshotBeforeChange();
        const barId = await firstRootFolderId();
        const rootId = await findOrCreateFolder(barId, 'AI 整理');
        const folderIdByPath = new Map<string, string>();
        const ensurePath = async (path: string): Promise<string> => {
          const cached = folderIdByPath.get(path);
          if (cached) return cached;
          const parts = path.split('/').filter(Boolean);
          let parent = rootId;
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
        for (const { path, bookmarkIds } of paths) {
          const targets = index.bookmarks.filter((b) => bookmarkIds.includes(b.id));
          if (targets.length === 0) continue;
          for (const b of targets) {
            let folder = index.foldersById.get(b.folderId);
            while (folder && folder.depth >= 1) {
              affectedSourceFolders.add(folder.id);
              folder = index.foldersById.get(folder.parentId);
            }
          }
          const targetFolder = await ensurePath(path);
          const rec = await moveBookmarksWithRecord(targets, targetFolder);
          await pushOp(rec);
          moved += targets.length;
        }
        await reload();
        const after = useAppStore.getState().index;
        const scopeFolder = scopeId === 'all' ? null : after.foldersById.get(scopeId);
        const emptyInScope = findEmptyFolders(after).filter(
          (f) =>
            affectedSourceFolders.has(f.id) &&
            (!scopeFolder || f.path.startsWith(`${scopeFolder.path}/`)),
        );
        const result = await deleteFolderTreesWithRecord(after, emptyInScope.map((f) => f.id));
        for (const delRec of result.records) {
          await pushOp(delRec);
          await pushAudit({ at: Date.now(), action: 'delete', count: delRec.affected.length, summary: delRec.summary });
        }
        if (result.deleted > 0) await reload();
        await pushAudit({ at: Date.now(), action: 'organize', count: moved, summary: `AI 整理：移动 ${moved} 条书签，删除 ${result.deleted} 个空目录` });
        setTaxonomy(null);
        setTurns([]);
        pushToast(`已分配 ${moved} 条书签，删除 ${result.deleted} 个空目录`);
      })();
    }, true);
  };

  const scopeCard = (
    <Section title="整理范围">
      <div className="flex flex-wrap items-center gap-3">
        <select className="input max-w-64" value={scopeId} onChange={(e) => setScopeId(e.target.value)}>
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
        <span className="text-xs text-[var(--text-3)]">共 {scopeBookmarks.length} 条会参与整理（内网地址不会发给 AI）</span>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--text-3)]">分类层级</span>
        <div className="tab-strip" role="tablist" aria-label="分类层级">
          {([1, 2, 3] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={depth === d}
              disabled={busy}
              onClick={() => setDepth(d)}
            >
              {d === 1 ? '一级（只分大类）' : d === 2 ? '二级（大类 + 小类）' : '三级（大类 + 小类 + 细分）'}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );

  return (
    <div className="page">
      <PageHeader title="智能整理" subtitle="让 AI 按主题给出分类方案，确认后才移动书签" />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />
        {scopeCard}

        {taxonomy && (
          <Section
            title="分类方案预览"
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={() => { setTaxonomy(null); setTurns([]); }}>
                  放弃
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={apply}>
                  确认并整理
                </button>
              </>
            }
          >
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <input
                  className="input max-w-72"
                  placeholder="不满意？输入调整要求，例如：把设计合并到工具"
                  value={refineText}
                  onChange={(e) => setRefineText(e.target.value)}
                />
                <button type="button" className="btn btn-sm" disabled={busy || !refineText.trim()} onClick={() => void refine()}>
                  {busy ? '调整中…' : '让 AI 调整方案'}
                </button>
              </div>
              {flattenTaxonomyPaths(taxonomy).map((p) => (
                <div key={p.path} className="panel flex items-center justify-between px-4 py-2.5">
                  <span className="text-sm font-medium">{p.path}</span>
                  <span className="text-xs text-[var(--text-3)]">{p.bookmarkIds.length} 条</span>
                </div>
              ))}
              <p className="text-xs text-[var(--text-3)]">
                共 {countTaxonomy(taxonomy).folders} 个分类，{countTaxonomy(taxonomy).bookmarks} 条书签
              </p>
            </div>
          </Section>
        )}

        {turns.length > 0 && (
          <Section title="AI 对话过程">
            <details className="panel">
              <summary className="cursor-pointer select-none px-4 py-2 text-xs text-[var(--text-3)]">
                AI 对话过程 · {turns.length} 轮（点开查看）
              </summary>
              <div className="space-y-1.5 p-3 pt-1">
                {turns.map((turn, i) => (
                  <div key={i} className="space-y-1.5 border-t pt-2 text-[11px] leading-5" style={{ borderColor: 'var(--border)' }}>
                    <div className="font-medium text-[var(--text-2)]">第 {i + 1} 轮</div>
                    <div>
                      <div className="text-[var(--text-3)]">发给 AI（提示词）</div>
                      <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                        {turn.prompt}
                      </pre>
                    </div>
                    {turn.reply !== undefined && (
                      <div>
                        <div className="text-[var(--text-3)]">AI 返回</div>
                        <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md p-1.5 text-[var(--text-2)]" style={{ background: 'var(--sub)' }}>
                          {turn.reply || '（空）'}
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
