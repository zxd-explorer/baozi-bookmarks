import { useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { callChat } from '../../core/ai/providers';
import { buildOrganizePrompt, countTaxonomy, flattenTaxonomyPaths, parseTaxonomy, type TaxonomyNode } from '../../core/organize';
import { bookmarksInFolder } from '../../core/bookmarks-view';
import { requestHostPermission } from '../lib/permissions';
import { findOrCreateFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { deleteFolderTreesWithRecord, moveBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { findEmptyFolders } from '../../core/folder';
import { PageHeader } from '../components/PageHeader';
import { Section, Steps } from '../components/Guide';
import { ThreeState } from '../components/ThreeState';
import { AiNotice } from '../components/AiNotice';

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
  const [busy, setBusy] = useState(false);
  const [taxonomy, setTaxonomy] = useState<TaxonomyNode[] | null>(null);
  const [refineText, setRefineText] = useState('');
  const aiReady = Boolean(settings.ai.baseUrl && settings.ai.apiKey && settings.ai.model);
  const abortRef = useRef<AbortController | null>(null);

  const folders = useMemo(() => index.folders.filter((f) => f.depth <= 1), [index]);
  const scopeBookmarks = useMemo(
    () => bookmarksInFolder(index, scopeId === 'all' ? null : scopeId),
    [index, scopeId],
  );

  const propose = async () => {
    if (!settings.ai.baseUrl || !settings.ai.apiKey || !settings.ai.model) {
      pushToast('先去「AI 助手」页填好接口地址、密钥和模型名');
      return;
    }
    const ok = await requestHostPermission();
    if (!ok) {
      pushToast('没拿到联网权限，连不上 AI 服务');
      return;
    }
    if (scopeBookmarks.length === 0) {
      pushToast('整理范围内没有书签');
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const content = await callChat(settings.ai, buildOrganizePrompt(scopeBookmarks), controller.signal);
      const allowed = new Set(scopeBookmarks.map((b) => b.id));
      const nodes = parseTaxonomy(content, allowed);
      if (nodes.length === 0) {
        pushToast('AI 没有返回可用的分类方案');
        return;
      }
      setTaxonomy(nodes);
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') pushToast('已取消');
      else pushToast(`生成分类失败：${e.message ?? String(err)}`);
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  };

  const refine = async () => {
    if (!taxonomy || !refineText.trim()) return;
    if (!settings.ai.baseUrl || !settings.ai.apiKey || !settings.ai.model) {
      pushToast('先去「AI 助手」页填好接口地址、密钥和模型名');
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const allowed = new Set(scopeBookmarks.map((b) => b.id));
      const prompt = [
        '这是当前的分类方案 JSON：',
        JSON.stringify(taxonomy),
        `请按用户要求调整：${refineText}`,
        '只输出调整后的 JSON：{"folders":[{"name":"分类","children":[],"bookmarkIds":["id"]}]}，不要输出其他内容。',
      ].join('\n');
      const content = await callChat(settings.ai, prompt, controller.signal);
      const nodes = parseTaxonomy(content, allowed);
      if (nodes.length === 0) {
        pushToast('AI 没有返回可用方案，换个说法试试');
        return;
      }
      setTaxonomy(nodes);
      setRefineText('');
      pushToast('方案已更新');
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name === 'AbortError') pushToast('已取消');
      else pushToast(`调整失败：${e.message ?? String(err)}`);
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
    </Section>
  );

  return (
    <div className="page">
      <PageHeader title="智能整理" subtitle="让 AI 按主题给出分类方案，确认后才移动书签" />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <AiNotice />
        {!aiReady ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Section title="怎么用">
              <Steps
                steps={[
                  { title: '配置 AI 助手', body: '在「AI 助手」页填好接口地址、密钥和模型，点测试连接。' },
                  { title: '选择整理范围', body: '选全部书签，或只整理某个文件夹。' },
                  { title: '确认方案再执行', body: 'AI 会给出分类方案，可以输入要求让它反复调整，确认后才会移动书签。' },
                ]}
              />
            </Section>
            <div className="flex flex-col gap-5">
              {scopeCard}
              <Section title="示例方案" className="flex-1">
                <div className="flex flex-wrap gap-2 text-xs text-[var(--text-3)]">
                  {['开发/前端', '开发/后端', '设计', '阅读', '工具', '待看'].map((c) => (
                    <span key={c} className="tag-chip">
                      {c}
                    </span>
                  ))}
                </div>
              </Section>
            </div>
          </div>
        ) : (
          scopeCard
        )}

        {taxonomy && (
          <Section
            title="分类方案预览"
            action={
              <>
                <button type="button" className="btn btn-sm" onClick={() => setTaxonomy(null)}>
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
      </ThreeState>
    </div>
  );
}
