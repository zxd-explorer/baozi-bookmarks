import { localeTag, t, tn } from '../../core/i18n';
import { useMemo, useRef, useState } from 'react';
import { Download, FileUp, History, Pencil, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { checksum, exportJson, parseBookmarksHtml, previewImport, serializeBookmarksHtml, type ParsedNode } from '../../core/importexport';
import { parseHttpUrl, urlKey } from '../../core/url';
import { buildMarkdownReport } from '../../core/report';
import { buildAiContextJson, buildAiContextMarkdown } from '../../core/ai-context';
import { newOpId, type OpRecord } from '../../core/undo';
import { addSnapshot, diffSnapshot, exportSnapshot, parseSnapshot, renameSnapshot, snapshotFromIndex } from '../../core/snapshots';
import { buildChangeListMarkdown, buildExportDiff, detectImportSource, summarizeChanges, type ImportSourceInfo } from '../../core/changes';
import { countDuplicateExtras } from '../../core/dedupe';
import { findEmptyFolders } from '../../core/folder';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, findChildFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { snapshotBeforeChange, takeSnapshotNow } from '../lib/autoSnapshot';
import { restoreSnapshot } from '../lib/snapshot-ops';
import { PageHeader } from '../components/PageHeader';
import { Section, Steps } from '../components/Guide';
import { ProgressBar } from '../components/Progress';
import { EmptyState } from '../components/EmptyState';
import { ThreeState } from '../components/ThreeState';
import type { Snapshot } from '../../core/types';

export function Transfer() {
  const index = useAppStore((s) => s.index);
  const tree = useAppStore((s) => s.tree);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const ops = useAppStore((s) => s.ops);
  const snapshots = useAppStore((s) => s.snapshots);
  const setSnapshots = useAppStore((s) => s.setSnapshots);
  const setMeta = useAppStore((s) => s.setMeta);
  const undo = useAppStore((s) => s.undo);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const snapFileRef = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState<{ id: string; summary: string } | null>(null);
  const [parsed, setParsed] = useState<ParsedNode[] | null>(null);
  const [source, setSource] = useState<ImportSourceInfo | null>(null);
  const [onlyNew, setOnlyNew] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useNavProgress('transfer', importProgress ?? (busy ? 'busy' : null));

  const preview = useMemo(() => (parsed ? previewImport(parsed, index) : null), [parsed, index]);
  const dupExtras = useMemo(() => countDuplicateExtras(index, meta), [index, meta]);
  const emptyFolderCount = useMemo(() => findEmptyFolders(index).length, [index]);
  const diff = useMemo(
    () => buildExportDiff(index, meta, ops, dupExtras, emptyFolderCount),
    [index, meta, ops, dupExtras, emptyFolderCount],
  );
  const changes = useMemo(() => summarizeChanges(ops), [ops]);

  const takeSnapshot = async () => {
    await takeSnapshotNow();
    pushToast(t('已创建恢复点'));
  };

  const restore = (snap: Snapshot) => {
    const d = diffSnapshot(snap, index, meta);
    askConfirm(
      t('用 {v0} 的恢复点替换当前书签树？会先自动备份当前状态。', { v0: new Date(snap.createdAt).toLocaleString(localeTag()) }),
      () => {
        void (async () => {
          setBusy(true);
          try {
            const app = useAppStore.getState();
            const current = snapshotFromIndex(app.index, app.meta, app.tree, '恢复前自动备份', ['恢复前自动备份']);
            await setSnapshots(addSnapshot(useAppStore.getState().snapshots, current));
            const nextMeta = await restoreSnapshot(snap, useAppStore.getState().meta);
            await setMeta(nextMeta);
            await reload();
            await pushAudit({
              at: Date.now(),
              action: 'restore',
              count: snap.bookmarkCount,
              summary: t('从恢复点恢复（{v0}）', { v0: new Date(snap.createdAt).toLocaleString(localeTag()) }),
            });
            pushToast(t('已从恢复点恢复'));
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            pushToast(
              message === 'snapshot-root-mismatch'
                ? t('恢复点根目录与当前浏览器不匹配，无法恢复')
                : t('恢复失败：{v0}', { v0: message }),
            );
          } finally {
            setBusy(false);
          }
        })();
      },
      true,
      {
        bullets: [
          t('当前 {v0} 条 → 快照 {v1} 条', { v0: index.bookmarks.length, v1: snap.bookmarkCount }),
          t('恢复后将新增 {v0} 条、删除 {v1} 条、修改 {v2} 条', { v0: d.added, v1: d.removed, v2: d.changed }),
          ...(d.metaChanged > 0
            ? [t('有 {v0} 个网址的标签/备注等元数据会合并更新', { v0: d.metaChanged })]
            : []),
          t('恢复前会自动备份当前状态'),
        ],
      },
    );
  };

  const removeSnapshot = (snap: Snapshot) => {
    askConfirm(t('删除这份恢复点？'), () => {
      void setSnapshots(useAppStore.getState().snapshots.filter((s) => s.id !== snap.id));
    }, true);
  };

  const saveRenameSnapshot = (id: string, raw: string) => {
    const summary = raw.trim();
    if (!summary) {
      pushToast(t('名称不能为空'));
      return;
    }
    void setSnapshots(renameSnapshot(useAppStore.getState().snapshots, id, summary)).then(() => {
      setRenaming(null);
      pushToast(t('已重命名恢复点'));
    });
  };

  const exportOneSnapshot = (snap: Snapshot) => {
    downloadText(t('包子书签恢复点.json'), exportSnapshot(snap), 'application/json');
    pushToast(t('已导出恢复点'));
  };

  const onSnapshotFile = async (file: File) => {
    try {
      const parsed = parseSnapshot(await file.text());
      const current = useAppStore.getState().snapshots;
      const uniqueSnap = current.some((s) => s.id === parsed.id)
        ? { ...parsed, id: `${parsed.id}-${Date.now()}` }
        : parsed;
      const next = addSnapshot(current, uniqueSnap);
      const dropped = Math.max(0, current.length + 1 - next.length);
      await setSnapshots(next);
      pushToast(
        dropped > 0
          ? t('已导入恢复点（保留最近 {v0} 份，旧的已移除）', { v0: next.length })
          : t('已导入恢复点'),
      );
    } catch {
      pushToast(t('恢复点文件无效'));
    }
  };

  const undoOp = (op: OpRecord) => {
    askConfirm(t('撤销「{v0}」？', { v0: op.summary }), () => {
      void undo(op.id)
        .then(() => pushToast(t('已撤销')))
        .catch((err) => pushToast(t('撤销失败：{v0}', { v0: err instanceof Error ? err.message : String(err) })));
    });
  };

  const onHtmlFile = async (file: File) => {
    const html = await file.text();
    const rawNodes = parseBookmarksHtml(html);
    const cleanNodes = (list: ParsedNode[]): ParsedNode[] =>
      list.flatMap((node) => {
        if (node.url) return parseHttpUrl(node.url) ? [node] : [];
        const children = cleanNodes(node.children ?? []);
        return children.length > 0 ? [{ ...node, children }] : [];
      });
    const nodes = cleanNodes(rawNodes);
    if (nodes.length === 0) {
      pushToast(t('这个文件里没有书签'));
      return;
    }
    setParsed(nodes);
    setSource(detectImportSource(html));
  };

  const doImport = () => {
    if (!parsed || !preview) return;
    const targetCount = onlyNew ? preview.newCount : preview.total;
    if (targetCount === 0) {
      pushToast(t('没有需要导入的书签'));
      return;
    }
    askConfirm(t('导入 {v0} 个书签到「导入的书签」？导入前会自动创建恢复点。', { v0: targetCount }), () => {
      setImportProgress({ done: 0, total: Math.max(1, targetCount) });
      void (async () => {
        await snapshotBeforeChange('导入书签前');
        const existingKeys = new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean));
        const planned: { title: string; url: string; folders: string[] }[] = [];
        const plan = (nodes: ParsedNode[], folders: string[]): void => {
          for (const node of nodes) {
            if (node.url) {
              const key = urlKey(node.url);
              if (onlyNew && key && existingKeys.has(key)) continue;
              if (key) existingKeys.add(key);
              planned.push({ title: node.title, url: node.url, folders });
            } else if (node.children) {
              plan(node.children, [...folders, node.title]);
            }
          }
        };
        plan(parsed, []);
        if (planned.length === 0) {
          pushToast(t('没有需要导入的书签'));
          return;
        }
        const barId = await firstRootFolderId();
        const affected: { bookmarkId?: string; folderId?: string; before: unknown; after: unknown }[] = [];
        const folderIds = new Map<string, string>();
        const rootName = t('导入的书签');
        let rootFolder = await findChildFolder(barId, rootName);
        if (!rootFolder) {
          rootFolder = await createFolder(barId, rootName);
          affected.push({ folderId: rootFolder, before: { parentId: barId, title: rootName, isFolder: true }, after: null });
        }
        let importedBookmarks = 0;
        let failed = 0;
        let doneCount = 0;
        let lastReport = 0;
        setImportProgress({ done: 0, total: planned.length });
        for (const item of planned) {
          try {
            let parentId = rootFolder;
            for (let i = 0; i < item.folders.length; i++) {
              const key = JSON.stringify(item.folders.slice(0, i + 1));
              let folderId = folderIds.get(key);
              if (!folderId) {
                const existing = await findChildFolder(parentId, item.folders[i]);
                if (existing) {
                  folderId = existing;
                } else {
                  const createdParentId = parentId;
                  folderId = await createFolder(createdParentId, item.folders[i]);
                  affected.push({
                    folderId,
                    before: { parentId: createdParentId, title: item.folders[i], isFolder: true },
                    after: null,
                  });
                }
                folderIds.set(key, folderId);
              }
              parentId = folderId;
            }
            const id = await createBookmark(parentId, item.title, item.url);
            importedBookmarks++;
            affected.push({ bookmarkId: id, before: null, after: { url: item.url, title: item.title } });
          } catch {
            failed++;
          }
          doneCount++;
          const now = Date.now();
          if (doneCount === planned.length || now - lastReport >= 100) {
            lastReport = now;
            setImportProgress({ done: doneCount, total: planned.length });
          }
        }
        if (affected.length > 0) {
          const rec = {
            id: newOpId(),
            at: Date.now(),
            action: 'import' as const,
            summary: t('导入 {v0} 个书签', { v0: importedBookmarks }),
            affected,
          };
          await pushOp(rec);
          await pushAudit({ at: Date.now(), action: 'import', count: importedBookmarks, summary: rec.summary });
        }
        await reload();
        setParsed(null);
        setSource(null);
        pushToast(
          failed > 0
            ? t('已导入 {v0} 个书签，{v1} 个失败', { v0: importedBookmarks, v1: failed })
            : t('已导入 {v0} 个书签', { v0: importedBookmarks }),
          undefined,
          t('已自动创建恢复点，可在「备份与恢复」还原'),
        );
      })()
        .catch((err) => pushToast(t('失败：') + (err instanceof Error ? err.message : String(err))))
        .finally(() => setImportProgress(null));
    });
  };

  const doImportJson = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text()) as Record<string, unknown>;
      if (!raw.meta || typeof raw.meta !== 'object' || Array.isArray(raw.meta)) {
        pushToast(t('JSON 里没有标签数据'));
        return;
      }
      if (raw.version !== undefined && raw.version !== 2) throw new Error('unsupported version');
      if (typeof raw.checksum === 'string') {
        const body = JSON.stringify({
          version: raw.version,
          exportedAt: raw.exportedAt,
          bookmarks: raw.bookmarks,
          meta: raw.meta,
        });
        if (checksum(body) !== raw.checksum) throw new Error('checksum mismatch');
      }
      const imported: Record<string, { tags: string[]; note?: string; alias?: string }> = Object.create(null);
      for (const [key, rawEntry] of Object.entries(raw.meta as Record<string, unknown>)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) continue;
        const entry = rawEntry as Record<string, unknown>;
        const tags = Array.isArray(entry.tags)
          ? [
              ...new Set(
                entry.tags
                  .filter((tag): tag is string => typeof tag === 'string')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              ),
            ]
          : [];
        const note = typeof entry.note === 'string' ? entry.note : undefined;
        const alias = typeof entry.alias === 'string' ? entry.alias : undefined;
        if (tags.length === 0 && !note && !alias) continue;
        imported[key] = { tags, note, alias };
      }
      const previewKeys = Object.keys(imported).slice(0, 3);
      if (previewKeys.length === 0) {
        pushToast(t('JSON 里没有可合并的标签或备注'));
        return;
      }
      askConfirm(
        t('合并 JSON 里的标签/备注？不会覆盖本地的检查结果、忽略标记与访问记录。执行前自动创建恢复点。'),
        () => {
          void (async () => {
            await snapshotBeforeChange('导入 JSON 前');
            const affected: {
              bookmarkId?: string;
              before: { urlKey: string; tags: string[]; note: string | null; alias: string | null };
              after: { urlKey: string; tags: string[]; note: string | null; alias: string | null };
            }[] = [];
            await useAppStore.getState().updateMeta((prev) => {
              const next = { ...prev };
              for (const [key, entry] of Object.entries(imported)) {
                const beforeEntry = next[key] ?? {};
                const beforeTags = beforeEntry.tags ?? [];
                const afterTags = [...new Set([...beforeTags, ...entry.tags])];
                const afterNote = beforeEntry.note ?? entry.note;
                const afterAlias = beforeEntry.alias ?? entry.alias;
                const beforeNote = beforeEntry.note ?? null;
                const beforeAlias = beforeEntry.alias ?? null;
                if (
                  JSON.stringify(beforeTags) === JSON.stringify(afterTags) &&
                  beforeNote === (afterNote ?? null) &&
                  beforeAlias === (afterAlias ?? null)
                ) {
                  continue;
                }
                next[key] = {
                  ...beforeEntry,
                  tags: afterTags,
                  ...(afterNote ? { note: afterNote } : {}),
                  ...(afterAlias ? { alias: afterAlias } : {}),
                };
                affected.push({
                  before: { urlKey: key, tags: beforeTags, note: beforeNote, alias: beforeAlias },
                  after: { urlKey: key, tags: afterTags, note: afterNote ?? null, alias: afterAlias ?? null },
                });
              }
              return affected.length > 0 ? next : prev;
            });
            if (affected.length === 0) {
              pushToast(t('没有新的标签或备注需要合并'));
              return;
            }
            const rec = {
              id: newOpId(),
              at: Date.now(),
              action: 'tag' as const,
              summary: t('合并 JSON 标签/备注 {v0} 条', { v0: affected.length }),
              affected,
            };
            await pushOp(rec);
            await pushAudit({ at: Date.now(), action: 'tag', count: affected.length, summary: rec.summary });
            pushToast(t('已合并标签和备注'), { label: t('撤销'), run: () => void undo(rec.id) });
          })();
        },
        false,
        {
          bullets: [t('只合并标签（并集）与被保留的备注/别名'), t('本地检查结果、忽略标记、访问记录保持不变')],
          sample: previewKeys,
        },
      );
    } catch (err) {
      pushToast(t('JSON 解析或校验失败：{v0}', { v0: err instanceof Error ? err.message : String(err) }));
    }
  };

  return (
    <div className="page">
      <PageHeader title={t('备份与恢复')} subtitle={t('导入导出、差异预览、恢复点与撤销')}>
        <input
          ref={snapFileRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onSnapshotFile(f);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn btn-sm" onClick={() => snapFileRef.current?.click()}>
          <FileUp size={14} aria-hidden />
          {t('导入恢复点')}</button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void takeSnapshot()}>
          <Save size={14} aria-hidden />
          {t('创建恢复点')}</button>
      </PageHeader>

      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void useAppStore.getState().load()}>
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Section title={t('从备份文件导入书签')}>
          <div className="flex flex-col gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onHtmlFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void onHtmlFile(f);
              }}
              className="flex flex-col items-center justify-center gap-1.5 rounded-[var(--radius)] border border-dashed px-4 py-4 text-center text-sm text-[var(--text-3)] transition-colors"
              style={{ borderColor: dragging ? 'var(--accent)' : 'var(--border-strong)', background: dragging ? 'var(--accent-soft)' : 'transparent' }}
            >
              <Upload size={18} strokeWidth={1.5} aria-hidden />
              {t('点击选择或拖入书签备份文件（.html）')}</button>
            {source && (
              <div className="panel grid grid-cols-2 gap-1.5 p-2.5 text-xs text-[var(--text-2)]">
                <span>{t('来源：')}{source.browser}</span>
                <span>{t('书签 {v0} 条', { v0: source.bookmarkCount })}</span>
                <span>{t('文件夹 {v0} 个', { v0: source.folderCount })}</span>
                <span>{t('重复 {v0} 条', { v0: source.duplicateCount })}</span>
                {source.earliest && <span>{t('最早 {v0}', { v0: new Date(source.earliest).toLocaleDateString(localeTag()) })}</span>}
                {source.latest && <span>{t('最新 {v0}', { v0: new Date(source.latest).toLocaleDateString(localeTag()) })}</span>}
              </div>
            )}
            {importProgress && (
              <div className="panel p-2.5">
                <div className="mb-1.5 flex justify-between text-xs text-[var(--text-3)]">
                  <span>{t('正在导入 {v0} / {v1}', { v0: importProgress.done, v1: importProgress.total })}</span>
                  <span>{Math.round((importProgress.done / importProgress.total) * 100)}%</span>
                </div>
                <ProgressBar percent={Math.round((importProgress.done / importProgress.total) * 100)} />
              </div>
            )}
            {preview && (
              <div className="panel flex flex-wrap items-center gap-2.5 p-2.5 text-xs">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
                  {t('只导入没有的')}</label>
                <span className="text-[var(--text-3)]">
                  {t('共 {v0} 条，已存在 {v1} 条', { v0: preview.total, v1: preview.existing })}</span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary ml-auto"
                  disabled={(onlyNew ? preview.newCount : preview.total) === 0}
                  onClick={doImport}
                >
                  {t('导入 {v0} 条', { v0: onlyNew ? preview.newCount : preview.total })}</button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm" onClick={() => jsonRef.current?.click()}>
                <FileUp size={13} aria-hidden />
                {t('合并另一份带标签的备份（.json）')}</button>
              <input
                ref={jsonRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void doImportJson(f);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </Section>

        <Section title={t('导出前差异预览')}>
          <div className="grid grid-cols-2 gap-1.5 text-xs sm:grid-cols-3">
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('当前书签 {v0} 条', { v0: diff.currentBookmarks })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('已删 {v0} 条', { v0: diff.deleted })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('移动 {v0} 条', { v0: diff.moved })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('改名 {v0} 条', { v0: diff.updated })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('打标签 {v0} 条', { v0: diff.tagged })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('重复 {v0} 条', { v0: diff.dupExtras })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{tn(diff.emptyFolderCount, '空文件夹 {v0} 个')}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('失效 {v0} 条', { v0: diff.broken })}</span>
            <span className="panel min-w-0 whitespace-normal break-words px-2 py-1.5 leading-snug">{t('导入 {v0} 条', { v0: diff.imports })}</span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 min-w-0">
            <button
              type="button"
              className="btn btn-sm btn-primary btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签.html'), serializeBookmarksHtml(tree), 'text/html')}
            >
              <Download size={13} aria-hidden />
              {t('导出书签备份（可导入浏览器）')}</button>
            <button
              type="button"
              className="btn btn-sm btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签变更清单.md'), buildChangeListMarkdown(changes, index, meta), 'text/markdown')}
            >
              <Download size={13} aria-hidden />
              {t('导出整理记录')}</button>
            <button
              type="button"
              className="btn btn-sm btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签.json'), exportJson(index, meta), 'application/json')}
            >
              <Download size={13} aria-hidden />
              {t('导出带标签的备份（.json）')}</button>
            <button
              type="button"
              className="btn btn-sm btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签报告.md'), buildMarkdownReport({ index, meta }), 'text/markdown')}
            >
              <Download size={13} aria-hidden />
              {t('导出整理报告')}</button>
            <button
              type="button"
              className="btn btn-sm btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签AI上下文包.md'), buildAiContextMarkdown(index, meta), 'text/markdown')}
            >
              <Download size={13} aria-hidden />
              {t('导出 AI 上下文包（.md）')}</button>
            <button
              type="button"
              className="btn btn-sm btn-wrap justify-start"
              onClick={() => downloadText(t('包子书签AI上下文包.json'), buildAiContextJson(index, meta), 'application/json')}
            >
              <Download size={13} aria-hidden />
              {t('导出 AI 上下文包（.json）')}</button>
          </div>
          <p className="mt-2 text-xs leading-5 text-[var(--text-3)]">
            {t('把去重后的书签、目录和标签导出给 AI 当作上下文；自动去掉跟踪参数，并跳过内网地址、带登录凭据与已忽略书签。')}
          </p>
        </Section>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Section title={t('恢复点 {v0} 份', { v0: snapshots.length })}>
          {snapshots.length === 0 ? (
            <EmptyState icon={Save} title={t('还没有恢复点')} desc={t('大整理前建议先创建一份')} action={{ label: t('创建恢复点'), onClick: () => void takeSnapshot() }} />
          ) : (
            <div className="panel max-h-72 overflow-y-auto">
              {snapshots.map((s) => (
                <div key={s.id} className="row !py-2">
                  {renaming?.id === s.id ? (
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <input
                        className="input !min-h-7 !w-40 max-w-full text-xs"
                        value={renaming.summary}
                        autoFocus
                        aria-label={t('恢复点名称')}
                        onChange={(e) => setRenaming({ ...renaming, summary: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveRenameSnapshot(s.id, renaming.summary);
                          if (e.key === 'Escape') setRenaming(null);
                        }}
                      />
                      <button type="button" className="btn btn-sm" onClick={() => saveRenameSnapshot(s.id, renaming.summary)}>
                        {t('保存')}</button>
                      <button type="button" className="btn btn-sm" onClick={() => setRenaming(null)}>
                        {t('取消')}</button>
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1 text-xs">
                      <span className="block break-words">
                        {new Date(s.createdAt).toLocaleString(localeTag())}{t('，{v0} 个书签', { v0: s.bookmarkCount })}</span>
                      {s.summary && <span className="block text-[11px] text-[var(--text-3)]">{t(s.summary)}</span>}
                      {s.changes && s.changes.length > 0 && (
                        <details className="mt-0.5 text-[11px] text-[var(--text-3)]">
                          <summary className="cursor-pointer">{t('变更明细 {v0} 条', { v0: s.changes.length })}</summary>
                          <ul className="mt-1 list-disc pl-4">
                            {s.changes.map((c, i) => (
                              <li key={i}>{t(c)}</li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </span>
                  )}
                  {renaming?.id !== s.id && (
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('重命名恢复点')}
                      title={t('重命名恢复点')}
                      onClick={() => setRenaming({ id: s.id, summary: s.summary ?? '' })}
                    >
                      <Pencil size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('导出恢复点')}
                      title={t('导出恢复点')}
                      onClick={() => exportOneSnapshot(s)}
                    >
                      <Download size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => restore(s)}>
                      <RotateCcw size={13} aria-hidden />
                      {t('恢复')}</button>
                    <button type="button" className="icon-btn" aria-label={t('删除恢复点')} onClick={() => removeSnapshot(s)}>
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                    </button>
                  </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title={t('可撤销操作记录 {v0} 条', { v0: ops.length })}>
          {ops.length === 0 ? (
            <EmptyState icon={History} title={t('还没有操作记录')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
          ) : (
            <div className="panel max-h-72 overflow-y-auto">
              {ops.map((op) => (
                <div key={op.id} className="row !py-2">
                  <span className={`min-w-0 flex-1 text-xs ${op.undone ? 'text-[var(--text-3)] line-through' : ''}`}>
                    {new Date(op.at).toLocaleString(localeTag())}，{op.summary}
                  </span>
                  {!op.undone && (
                    <button type="button" className="btn btn-sm shrink-0" onClick={() => undoOp(op)}>
                      {t('撤销')}</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section title={t('回写到浏览器')}>
        <details>
          <summary className="cursor-pointer text-sm text-[var(--text-2)]">{t('导出后怎么放回浏览器（展开步骤）')}</summary>
          <div className="mt-3">
            <Steps
              steps={[
                { title: t('先备份当前书签'), body: t('在浏览器里导出当前书签留一份备份。') },
                { title: t('导出书签备份'), body: t('点上面的「导出书签备份（可导入浏览器）」下载文件。') },
                { title: t('导入浏览器'), body: t('打开书签管理页（Chrome / Edge：Ctrl+Shift+O），右上角「更多」→「导入书签」选文件。浏览器会放到「已导入」文件夹，不会自动删旧书签。') },
                { title: t('确认后手动清理'), body: t('检查「已导入」无误后再手动删旧文件夹。Firefox：书签管理器 → 导入和备份 → 从 HTML 导入。') },
              ]}
            />
          </div>
        </details>
      </Section>
      </ThreeState>
    </div>
  );
}
