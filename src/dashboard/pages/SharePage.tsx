import { t } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { previewImport, serializeBookmarkListHtml } from '../../core/importexport';
import { urlKey } from '../../core/url';
import {
  buildShareText,
  collectShareItems,
  decodeShareInput,
  encodeShareCode,
  type ShareItem,
  type ShareScope,
} from '../../core/share-code';
import { newOpId } from '../../core/undo';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, findChildFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { PageHeader } from '../components/PageHeader';

function parseScope(value: string): ShareScope {
  if (value.startsWith('folder:')) return { type: 'folder', folderId: value.slice('folder:'.length) };
  if (value.startsWith('tag:')) return { type: 'tag', tag: value.slice('tag:'.length) };
  return { type: 'all' };
}

export function SharePage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [onlyNew, setOnlyNew] = useState(true);
  const [scopeValue, setScopeValue] = useState('all');
  const [shareOutput, setShareOutput] = useState<string | null>(null);
  const [shareInput, setShareInput] = useState('');
  const [shareItems, setShareItems] = useState<ShareItem[] | null>(null);

  const scope = useMemo(() => parseScope(scopeValue), [scopeValue]);
  const scopeResult = useMemo(() => collectShareItems(index, meta, scope), [index, meta, scope]);
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const entry of Object.values(meta)) for (const tag of entry.tags ?? []) set.add(tag);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [meta]);
  const folders = useMemo(() => [...index.folders].sort((a, b) => a.path.localeCompare(b.path)), [index]);

  const sharePreview = useMemo(
    () => (shareItems ? previewImport(shareItems.map((it) => ({ title: it.title, url: it.url })), index) : null),
    [shareItems, index],
  );

  const currentItems = () => {
    if (scopeResult.items.length === 0) {
      pushToast(t('没有可分享的书签'));
      return null;
    }
    return scopeResult.items;
  };

  const doGenerateShareCode = async () => {
    const items = currentItems();
    if (!items) return;
    setShareOutput(await encodeShareCode(items));
  };

  const copyText = (text: string, okMsg: string) => {
    const p = navigator.clipboard?.writeText(text);
    if (!p) {
      pushToast(t('复制失败'));
      return;
    }
    void p.then(() => pushToast(okMsg)).catch(() => pushToast(t('复制失败')));
  };

  const doCopyShareText = () => {
    const items = currentItems();
    if (!items) return;
    const text = buildShareText(items);
    setShareOutput(text);
    copyText(text, t('已复制文本清单'));
  };

  const doExportShareFile = () => {
    const items = currentItems();
    if (!items) return;
    downloadText(
      t('包子书签分享.html'),
      serializeBookmarkListHtml(items.map((it) => ({ title: it.title, url: it.url }))),
      'text/html',
    );
    pushToast(t('已导出书签文件'));
  };

  const doParseShareCode = async () => {
    try {
      const items = await decodeShareInput(shareInput);
      setShareItems(items);
      pushToast(t('解析出 {v0} 条书签', { v0: items.length }));
    } catch {
      setShareItems(null);
      pushToast(t('分享码或文本清单无效'));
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
        await snapshotBeforeChange('导入书签前');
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

  return (
    <div className="page">
      <PageHeader title={t('离线分享码')} subtitle={t('把书签压成一串文本发给别人，纯本地不上传')} />
      <section className="card">
        <div className="card-body flex flex-col gap-6">
          <p className="text-xs leading-5 text-[var(--text-3)]">
            {t('先选分享范围，再生成分享码、复制文本清单或导出书签文件；自动跳过内网地址、带登录凭据与已忽略书签，并去掉跟踪参数。')}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-3)]">{t('分享范围')}</span>
              <select className="input !w-auto min-w-56 text-sm" value={scopeValue} onChange={(e) => setScopeValue(e.target.value)}>
                <option value="all">{t('全部书签')}</option>
                <optgroup label={t('文件夹')}>
                  {folders.map((f) => (
                    <option key={f.id} value={`folder:${f.id}`}>
                      {f.path}
                    </option>
                  ))}
                </optgroup>
                {tags.length > 0 && (
                  <optgroup label={t('标签')}>
                    {tags.map((tag) => (
                      <option key={tag} value={`tag:${tag}`}>
                        {tag}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
            <span className="text-xs text-[var(--text-3)]">
              {t('本范围共 {v0} 条', { v0: scopeResult.items.length })}
              {scopeResult.skippedPrivate + scopeResult.skippedIgnored > 0 &&
                t('（跳过隐私 {v0} 条、已忽略 {v1} 条）', {
                  v0: scopeResult.skippedPrivate,
                  v1: scopeResult.skippedIgnored,
                })}
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">{t('分享给别人')}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void doGenerateShareCode()}>
                {t('生成分享码')}</button>
              <button type="button" className="btn btn-sm" onClick={doCopyShareText}>
                {t('复制文本清单')}</button>
              <button type="button" className="btn btn-sm" onClick={doExportShareFile}>
                {t('导出书签文件（.html）')}</button>
              {shareOutput && (
                <button type="button" className="btn btn-sm" onClick={() => copyText(shareOutput, t('已复制'))}>
                  {t('复制')}</button>
              )}
            </div>
            {shareOutput && (
              <textarea
                readOnly
                className="input !min-h-40 w-full resize-y break-all text-xs leading-6"
                aria-label={t('分享内容')}
                value={shareOutput}
              />
            )}
          </div>

          <div className="flex flex-col gap-3 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
            <h3 className="text-sm font-medium">{t('导入别人的分享码')}</h3>
            <textarea
              className="input !min-h-32 w-full resize-y break-all text-xs leading-6"
              placeholder={t('粘贴分享码或文本清单')}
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
      </section>
    </div>
  );
}
