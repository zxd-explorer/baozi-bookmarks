import { localeTag, t } from '../../core/i18n';
import { useMemo, useRef, useState } from 'react';
import { Download, FileUp, Upload } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { exportJson, parseBookmarksHtml, previewImport, serializeBookmarksHtml, type ParsedNode } from '../../core/importexport';
import { urlKey } from '../../core/url';
import { buildMarkdownReport } from '../../core/report';
import { buildAiContextJson, buildAiContextMarkdown } from '../../core/ai-context';
import { collectShareItems, decodeShareCode, encodeShareCode, type ShareItem } from '../../core/share-code';
import { newOpId } from '../../core/undo';
import { buildChangeListMarkdown, buildExportDiff, detectImportSource, summarizeChanges, type ImportSourceInfo } from '../../core/changes';
import { countDuplicateExtras } from '../../core/dedupe';
import { findEmptyFolders } from '../../core/folder';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, findChildFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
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
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [shareStats, setShareStats] = useState<{ total: number; skippedPrivate: number; skippedIgnored: number; collapsedDuplicates: number } | null>(null);
  const [shareInput, setShareInput] = useState('');
  const [shareItems, setShareItems] = useState<ShareItem[] | null>(null);

  const preview = useMemo(() => (parsed ? previewImport(parsed, index) : null), [parsed, index]);
  const sharePreview = useMemo(
    () => (shareItems ? previewImport(shareItems.map((it) => ({ title: it.title, url: it.url })), index) : null),
    [shareItems, index],
  );
  const dupExtras = useMemo(() => countDuplicateExtras(index, meta), [index, meta]);
  const emptyFolderCount = useMemo(() => findEmptyFolders(index).length, [index]);
  const diff = useMemo(
    () => buildExportDiff(index, meta, ops, dupExtras, emptyFolderCount),
    [index, meta, ops, dupExtras, emptyFolderCount],
  );
  const changes = useMemo(() => summarizeChanges(ops), [ops]);

  const onHtmlFile = async (file: File) => {
    const html = await file.text();
    const nodes = parseBookmarksHtml(html);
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
      void (async () => {
        await snapshotBeforeChange(t('导入书签前'));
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
        let doneCount = 0;
        let lastReport = 0;
        setImportProgress({ done: 0, total: planned.length });
        for (const item of planned) {
          let parentId = rootFolder;
          for (let i = 0; i < item.folders.length; i++) {
            const key = JSON.stringify(item.folders.slice(0, i + 1));
            let folderId = folderIds.get(key);
            if (!folderId) {
              const createdParentId = parentId;
              folderId = await createFolder(createdParentId, item.folders[i]);
              folderIds.set(key, folderId);
              affected.push({
                folderId,
                before: { parentId: createdParentId, title: item.folders[i], isFolder: true },
                after: null,
              });
            }
            parentId = folderId;
          }
          const id = await createBookmark(parentId, item.title, item.url);
          importedBookmarks++;
          doneCount++;
          const now = Date.now();
          if (doneCount === planned.length || now - lastReport >= 100) {
            lastReport = now;
            setImportProgress({ done: doneCount, total: planned.length });
          }
          affected.push({ bookmarkId: id, before: null, after: { url: item.url, title: item.title } });
        }
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'import' as const,
          summary: t('导入 {v0} 个书签', { v0: importedBookmarks }),
          affected,
        };
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'import', count: importedBookmarks, summary: rec.summary });
        await reload();
        setParsed(null);
        setSource(null);
        setImportProgress(null);
        pushToast(t('已导入 {v0} 个书签', { v0: importedBookmarks }));
      })();
    });
  };

  const doGenerateShareCode = async () => {
    const res = collectShareItems(index, meta);
    if (res.items.length === 0) {
      pushToast(t('没有可分享的书签'));
      return;
    }
    setShareCode(await encodeShareCode(res.items));
    setShareStats({
      total: res.items.length,
      skippedPrivate: res.skippedPrivate,
      skippedIgnored: res.skippedIgnored,
      collapsedDuplicates: res.collapsedDuplicates,
    });
  };

  const doParseShareCode = async () => {
    try {
      const items = await decodeShareCode(shareInput);
      setShareItems(items);
      pushToast(t('解析出 {v0} 条书签', { v0: items.length }));
    } catch {
      setShareItems(null);
      pushToast(t('分享码无效或已损坏'));
    }
  };

  const doShareImport = () => {
    if (!shareItems || !sharePreview) return;
    const targetCount = onlyNew ? sharePreview.newCount : sharePreview.total;
    if (targetCount === 0) {
      pushToast(t('没有需要导入的书签'));
      return;
    }
    askConfirm(t('导入分享码 {v0} 个书签到「导入的书签」？导入前会自动创建恢复点。', { v0: targetCount }), () => {
      void (async () => {
        await snapshotBeforeChange(t('导入书签前'));
        const existingKeys = new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean));
        const planned: ShareItem[] = [];
        for (const item of shareItems) {
          const key = urlKey(item.url);
          if (onlyNew && key && existingKeys.has(key)) continue;
          if (key) existingKeys.add(key);
          planned.push(item);
        }
        if (planned.length === 0) {
          pushToast(t('没有需要导入的书签'));
          return;
        }
        const barId = await firstRootFolderId();
        const affected: { bookmarkId?: string; folderId?: string; before: unknown; after: unknown }[] = [];
        const rootName = t('导入的书签');
        let rootFolder = await findChildFolder(barId, rootName);
        if (!rootFolder) {
          rootFolder = await createFolder(barId, rootName);
          affected.push({ folderId: rootFolder, before: { parentId: barId, title: rootName, isFolder: true }, after: null });
        }
        const merged = { ...meta };
        const tagAffected: { before: { urlKey: string; tags: string[] }; after: { urlKey: string; tags: string[] } }[] = [];
        let imported = 0;
        for (const item of planned) {
          const id = await createBookmark(rootFolder, item.title, item.url);
          imported++;
          affected.push({ bookmarkId: id, before: null, after: { url: item.url, title: item.title } });
          const key = urlKey(item.url);
          if (!key || item.tags.length === 0) continue;
          const before = merged[key]?.tags ?? [];
          const after = [...new Set([...before, ...item.tags])];
          if (after.length === before.length) continue;
          merged[key] = { ...(merged[key] ?? {}), tags: after };
          tagAffected.push({ before: { urlKey: key, tags: before }, after: { urlKey: key, tags: after } });
        }
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'import' as const,
          summary: t('导入分享码 {v0} 个书签', { v0: imported }),
          affected,
        };
        if (tagAffected.length > 0) {
          await pushOp({
            id: newOpId(),
            at: Date.now(),
            action: 'tag',
            summary: t('导入分享码 {v0} 个书签', { v0: imported }),
            affected: tagAffected,
          });
          await useAppStore.getState().setMeta(merged);
        }
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'import', count: imported, summary: rec.summary });
        await reload();
        setShareItems(null);
        setShareInput('');
        pushToast(t('已导入分享码 {v0} 个书签', { v0: imported }));
      })();
    });
  };

  const doImportJson = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { meta?: Record<string, { tags?: string[]; note?: string }> };
      if (!data.meta) {
        pushToast(t('JSON 里没有标签数据'));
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
      pushToast(t('已合并标签和备注'));
    } catch {
      pushToast(t('JSON 解析失败'));
    }
  };

  return (
    <div className="page">
      <PageHeader title={t('导入导出')} subtitle={t('备份、迁移与差异预览')}>
        <span className="text-xs text-[var(--text-3)]">{t('推荐流程：先创建恢复点 → 导入 → 整理 → 差异预览 → 导出')}</span>
      </PageHeader>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Section title={t('从备份文件导入书签')}>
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
              {t('点击选择或拖入书签备份文件（.html）')}</button>
            {source && (
              <div className="panel grid grid-cols-2 gap-2 p-3 text-xs text-[var(--text-2)]">
                <span>{t('来源：')}{source.browser}</span>
                <span>{t('书签 {v0} 条', { v0: source.bookmarkCount })}</span>
                <span>{t('文件夹 {v0} 个', { v0: source.folderCount })}</span>
                <span>{t('重复 {v0} 条', { v0: source.duplicateCount })}</span>
                {source.earliest && <span>{t('最早 {v0}', { v0: new Date(source.earliest).toLocaleDateString(localeTag()) })}</span>}
                {source.latest && <span>{t('最新 {v0}', { v0: new Date(source.latest).toLocaleDateString(localeTag()) })}</span>}
              </div>
            )}
            {importProgress && (
              <div className="panel p-3">
                <div className="mb-1.5 flex justify-between text-xs text-[var(--text-3)]">
                  <span>{t('正在导入 {v0} / {v1}', { v0: importProgress.done, v1: importProgress.total })}</span>
                  <span>{Math.round((importProgress.done / importProgress.total) * 100)}%</span>
                </div>
                <ProgressBar percent={Math.round((importProgress.done / importProgress.total) * 100)} />
              </div>
            )}
            {preview && (
              <div className="panel flex flex-wrap items-center gap-3 p-3 text-xs">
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
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
            <span className="panel px-3 py-2">{t('当前书签 {v0} 条', { v0: diff.currentBookmarks })}</span>
            <span className="panel px-3 py-2">{t('已删 {v0} 条', { v0: diff.deleted })}</span>
            <span className="panel px-3 py-2">{t('移动 {v0} 条', { v0: diff.moved })}</span>
            <span className="panel px-3 py-2">{t('改名 {v0} 条', { v0: diff.updated })}</span>
            <span className="panel px-3 py-2">{t('打标签 {v0} 条', { v0: diff.tagged })}</span>
            <span className="panel px-3 py-2">{t('重复 {v0} 条', { v0: diff.dupExtras })}</span>
            <span className="panel px-3 py-2">{t('空文件夹 {v0} 个', { v0: diff.emptyFolderCount })}</span>
            <span className="panel px-3 py-2">{t('失效 {v0} 条', { v0: diff.broken })}</span>
            <span className="panel px-3 py-2">{t('导入 {v0} 条', { v0: diff.imports })}</span>
          </div>
          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              className="btn btn-primary justify-start"
              onClick={() => downloadText(t('包子书签.html'), serializeBookmarksHtml(index), 'text/html')}
            >
              <Download size={14} aria-hidden />
              {t('导出书签备份（可导入浏览器）')}</button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText(t('包子书签变更清单.md'), buildChangeListMarkdown(changes, index, meta), 'text/markdown')}
            >
              <Download size={14} aria-hidden />
              {t('导出整理记录')}</button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText(t('包子书签.json'), exportJson(index, meta), 'application/json')}
            >
              <Download size={14} aria-hidden />
              {t('导出带标签的备份（.json）')}</button>
            <button
              type="button"
              className="btn justify-start"
              onClick={() => downloadText(t('包子书签报告.md'), buildMarkdownReport({ index, meta }), 'text/markdown')}
            >
              <Download size={14} aria-hidden />
              {t('导出整理报告')}</button>
            <div className="mt-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
              <p className="mb-2 text-xs leading-5 text-[var(--text-3)]">
                {t('把去重后的书签、目录和标签导出给 AI 当作上下文；自动去掉跟踪参数，并跳过内网地址、带登录凭据与已忽略书签。')}
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  className="btn justify-start"
                  onClick={() => downloadText(t('包子书签AI上下文包.md'), buildAiContextMarkdown(index, meta), 'text/markdown')}
                >
                  <Download size={14} aria-hidden />
                  {t('导出 AI 上下文包（.md）')}</button>
                <button
                  type="button"
                  className="btn justify-start"
                  onClick={() => downloadText(t('包子书签AI上下文包.json'), buildAiContextJson(index, meta), 'application/json')}
                >
                  <Download size={14} aria-hidden />
                  {t('导出 AI 上下文包（.json）')}</button>
              </div>
            </div>
          </div>
        </Section>
      </div>

      <Section title={t('离线分享码')}>
        <div className="flex flex-col gap-4">
          <p className="text-xs leading-5 text-[var(--text-3)]">
            {t('把书签压成一串文本发给别人；自动跳过内网地址、带登录凭据与已忽略书签，并去掉跟踪参数。')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void doGenerateShareCode()}>
              {t('生成分享码')}</button>
            {shareCode && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void navigator.clipboard?.writeText(shareCode).then(() => pushToast(t('已复制分享码')))
                }
              >
                {t('复制分享码')}</button>
            )}
            {shareStats && (
              <span className="text-xs text-[var(--text-3)]">
                {t('共 {v0} 条；跳过隐私 {v1} 条，跳过已忽略 {v2} 条，合并重复 {v3} 条', {
                  v0: shareStats.total,
                  v1: shareStats.skippedPrivate,
                  v2: shareStats.skippedIgnored,
                  v3: shareStats.collapsedDuplicates,
                })}
              </span>
            )}
          </div>
          {shareCode && (
            <textarea readOnly className="input min-h-24 w-full resize-y text-xs leading-5" value={shareCode} />
          )}
          <div className="flex flex-col gap-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
            <textarea
              className="input min-h-24 w-full resize-y text-xs leading-5"
              placeholder={t('粘贴对方的分享码')}
              value={shareInput}
              onChange={(e) => setShareInput(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm" disabled={!shareInput.trim()} onClick={() => void doParseShareCode()}>
                {t('解析分享码')}</button>
              {sharePreview && (
                <>
                  <label className="flex items-center gap-1.5 text-xs">
                    <input type="checkbox" className="accent-[var(--accent)]" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
                    {t('只导入没有的')}</label>
                  <span className="text-xs text-[var(--text-3)]">
                    {t('共 {v0} 条，已存在 {v1} 条', { v0: sharePreview.total, v1: sharePreview.existing })}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary ml-auto"
                    disabled={(onlyNew ? sharePreview.newCount : sharePreview.total) === 0}
                    onClick={doShareImport}
                  >
                    {t('导入 {v0} 条', { v0: onlyNew ? sharePreview.newCount : sharePreview.total })}</button>
                </>
              )}
            </div>
          </div>
        </div>
      </Section>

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
    </div>
  );
}
