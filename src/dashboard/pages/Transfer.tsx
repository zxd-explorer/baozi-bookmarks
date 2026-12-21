import { useRef, useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { exportJson, parseBookmarksHtml, previewImport, serializeBookmarksHtml, type ParsedNode } from '../../core/importexport';
import { urlKey } from '../../core/url';
import { buildMarkdownReport } from '../../core/report';
import { newOpId } from '../../core/undo';
import { buildChangeListMarkdown, buildExportDiff, detectImportSource, summarizeChanges, type ImportSourceInfo } from '../../core/changes';
import { countDuplicateExtras } from '../../core/dedupe';
import { findEmptyFolders } from '../../core/folder';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, findOrCreateFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { PageHeader } from '../components/PageHeader';
import { Section, Steps } from '../components/Guide';
import { ProgressBar } from '../components/Progress';

export function Transfer() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const ops = useAppStore((s) => s.ops);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedNode[] | null>(null);
  const [source, setSource] = useState<ImportSourceInfo | null>(null);
  const [onlyNew, setOnlyNew] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);

  const preview = parsed ? previewImport(parsed, index) : null;
  const dupExtras = countDuplicateExtras(index);
  const emptyFolderCount = findEmptyFolders(index).length;
  const diff = buildExportDiff(index, meta, ops, dupExtras, emptyFolderCount);
  const changes = summarizeChanges(ops);

  const onHtmlFile = async (file: File) => {
    const html = await file.text();
    const nodes = parseBookmarksHtml(html);
    if (nodes.length === 0) {
      pushToast('这个文件里没有书签');
      return;
    }
    setParsed(nodes);
    setSource(detectImportSource(html));
  };

  const doImport = () => {
    if (!parsed || !preview) return;
    const targetCount = onlyNew ? preview.newCount : preview.total;
    if (targetCount === 0) {
      pushToast('没有需要导入的书签');
      return;
    }
    askConfirm(`导入 ${targetCount} 个书签到「导入的书签」？导入前会自动创建恢复点。`, () => {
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
          pushToast('没有需要导入的书签');
          return;
        }
        const barId = await firstRootFolderId();
        const affected: { bookmarkId?: string; before: unknown; after: unknown }[] = [];
        const folderIds = new Map<string, string>();
        let rootFolder: string | null = null;
        let doneCount = 0;
        setImportProgress({ done: 0, total: planned.length });
        for (const item of planned) {
          if (!rootFolder) rootFolder = await findOrCreateFolder(barId, '导入的书签');
          let parentId = rootFolder;
          for (let i = 0; i < item.folders.length; i++) {
            const key = JSON.stringify(item.folders.slice(0, i + 1));
            let folderId = folderIds.get(key);
            if (!folderId) {
              folderId = await createFolder(parentId, item.folders[i]);
              folderIds.set(key, folderId);
            }
            parentId = folderId;
          }
          const id = await createBookmark(parentId, item.title, item.url);
          doneCount++;
          setImportProgress({ done: doneCount, total: planned.length });
          affected.push({ bookmarkId: id, before: null, after: { url: item.url, title: item.title } });
        }
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'import' as const,
          summary: `导入 ${affected.length} 个书签`,
          affected,
        };
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'import', count: affected.length, summary: rec.summary });
        await reload();
        setParsed(null);
        setSource(null);
        setImportProgress(null);
        pushToast(`已导入 ${affected.length} 个书签`);
      })();
    });
  };

  const doImportJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { meta?: Record<string, { tags?: string[]; note?: string }> };
      if (!data.meta) {
        pushToast('JSON 里没有标签数据');
        return;
      }
      const merged = { ...meta };
      for (const [key, entry] of Object.entries(data.meta)) {
        merged[key] = {
          ...(merged[key] ?? {}),
          ...entry,
          tags: [...new Set([...(merged[key]?.tags ?? []), ...(entry.tags ?? [])])],
        };
      }
      await useAppStore.getState().setMeta(merged);
      pushToast('已合并标签和备注');
    } catch {
      pushToast('JSON 解析失败');
    }
  };

  return (
    <div className="page">
      <PageHeader title="导入导出" subtitle="备份、迁移与差异预览">
        <span className="text-xs text-[var(--text-3)]">推荐流程：先创建恢复点 → 导入 → 整理 → 差异预览 → 导出</span>
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Section title="从备份文件导入书签">
          <div className="flex flex-col gap-4">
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
              className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius)] border border-dashed px-4 py-6 text-center text-sm text-[var(--text-3)] transition-colors"
              style={{ borderColor: dragging ? 'var(--accent)' : 'var(--border-strong)', background: dragging ? 'var(--accent-soft)' : 'transparent' }}
            >
              <Upload size={20} strokeWidth={1.5} aria-hidden />
              点击选择或拖入书签备份文件（.html）
            </button>
            {source && (
              <div className="panel grid grid-cols-2 gap-2 p-3 text-xs text-[var(--text-2)]">
                <span>来源：{source.browser}</span>
                <span>书签 {source.bookmarkCount} 条</span>
                <span>文件夹 {source.folderCount} 个</span>
                <span>重复 {source.duplicateCount} 条</span>
                {source.earliest && <span>最早 {new Date(source.earliest).toLocaleDateString('zh-CN')}</span>}
                {source.latest && <span>最新 {new Date(source.latest).toLocaleDateString('zh-CN')}</span>}
              </div>
            )}
            {importProgress && (
              <div className="panel p-3">
                <div className="mb-1.5 flex justify-between text-xs text-[var(--text-3)]">
                  <span>正在导入 {importProgress.done} / {importProgress.total}</span>
                  <span>{Math.round((importProgress.done / importProgress.total) * 100)}%</span>
                </div>
                <ProgressBar percent={Math.round((importProgress.done / importProgress.total) * 100)} />
              </div>
            )}
            {preview && (
              <div className="panel flex flex-wrap items-center gap-3 p-3 text-xs">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" className="accent-[var(--accent)]" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
                  只导入没有的
                </label>
                <span className="text-[var(--text-3)]">
                  共 {preview.total} 条，已存在 {preview.existing} 条
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-primary ml-auto"
                  disabled={(onlyNew ? preview.newCount : preview.total) === 0}
                  onClick={doImport}
                >
                  导入 {onlyNew ? preview.newCount : preview.total} 条
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm" onClick={() => jsonRef.current?.click()}>
                <FileUp size={13} aria-hidden />
                合并另一份带标签的备份（.json）
              </button>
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
            <div className="panel space-y-1 p-3 text-xs text-[var(--text-3)]">
              <p>支持 Chrome / Edge / Firefox / Safari 导出的 HTML 书签文件。</p>
              <p>新书签会放到书签栏下的「导入的书签」，已存在的网址会自动跳过。</p>
              <p>导入后可到右侧差异预览检查，再导出整理后的 HTML。</p>
            </div>
          </div>
        </Section>

        <Section title="导出前差异预览">
          <p className="mb-3 text-xs text-[var(--text-3)]">下面是你整理前后的变化统计，确认无误再导出。</p>
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <span className="panel px-3 py-2">当前书签 <b className="tabular-nums">{diff.currentBookmarks}</b> 条</span>
            <span className="panel px-3 py-2">已删 <b className="tabular-nums">{diff.deleted}</b> 条</span>
            <span className="panel px-3 py-2">移动 <b className="tabular-nums">{diff.moved}</b> 条</span>
            <span className="panel px-3 py-2">改名 <b className="tabular-nums">{diff.updated}</b> 条</span>
            <span className="panel px-3 py-2">打标签 <b className="tabular-nums">{diff.tagged}</b> 条</span>
            <span className="panel px-3 py-2">重复 <b className="tabular-nums">{diff.dupExtras}</b> 条</span>
            <span className="panel px-3 py-2">空文件夹 <b className="tabular-nums">{diff.emptyFolderCount}</b> 个</span>
            <span className="panel px-3 py-2">失效 <b className="tabular-nums">{diff.broken}</b> 条</span>
            <span className="panel px-3 py-2">导入 <b className="tabular-nums">{diff.imports}</b> 条</span>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              className="btn btn-primary justify-start"
              onClick={() => downloadText('包子书签.html', serializeBookmarksHtml(index), 'text/html')}
            >
              <Download size={14} aria-hidden />
              导出书签备份（可导入浏览器）
            </button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText('包子书签变更清单.md', buildChangeListMarkdown(changes, index, meta), 'text/markdown')}
            >
              <Download size={14} aria-hidden />
              导出整理记录
            </button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText('包子书签.json', exportJson(index, meta), 'application/json')}
            >
              <Download size={14} aria-hidden />
              导出带标签的备份（.json）
            </button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText('包子书签报告.md', buildMarkdownReport({ index, meta }), 'text/markdown')}
            >
              <Download size={14} aria-hidden />
              导出整理报告
            </button>
          </div>
        </Section>
      </div>

      <Section title="回写到浏览器">
        <details>
          <summary className="cursor-pointer text-sm text-[var(--text-2)]">导出后怎么放回浏览器（展开步骤）</summary>
          <div className="mt-3">
            <Steps
              steps={[
                { title: '先备份当前书签', body: '在浏览器里导出当前书签留一份备份。' },
                { title: '导出书签备份', body: '点上面的「导出书签备份（可导入浏览器）」下载文件。' },
                { title: '导入浏览器', body: '打开书签管理页（Chrome / Edge：Ctrl+Shift+O），右上角「更多」→「导入书签」选文件。浏览器会放到「已导入」文件夹，不会自动删旧书签。' },
                { title: '确认后手动清理', body: '检查「已导入」无误后再手动删旧文件夹。Firefox：书签管理器 → 导入和备份 → 从 HTML 导入。' },
              ]}
            />
          </div>
        </details>
      </Section>
    </div>
  );
}
