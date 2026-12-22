import { t } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { previewImport } from '../../core/importexport';
import { urlKey } from '../../core/url';
import { collectShareItems, decodeShareCode, encodeShareCode, type ShareItem } from '../../core/share-code';
import { newOpId } from '../../core/undo';
import { createBookmark, createFolder, findChildFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { PageHeader } from '../components/PageHeader';

export function SharePage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [onlyNew, setOnlyNew] = useState(true);
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [shareStats, setShareStats] = useState<{ total: number; skippedPrivate: number; skippedIgnored: number; collapsedDuplicates: number } | null>(null);
  const [shareInput, setShareInput] = useState('');
  const [shareItems, setShareItems] = useState<ShareItem[] | null>(null);

  const sharePreview = useMemo(
    () => (shareItems ? previewImport(shareItems.map((it) => ({ title: it.title, url: it.url })), index) : null),
    [shareItems, index],
  );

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
            {t('把书签压成一串文本发给别人；自动跳过内网地址、带登录凭据与已忽略书签，并去掉跟踪参数。')}
          </p>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-medium">{t('分享给别人')}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void doGenerateShareCode()}>
                {t('生成分享码')}</button>
              {shareCode && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void navigator.clipboard?.writeText(shareCode).then(() => pushToast(t('已复制分享码')))}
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
              <textarea
                readOnly
                className="input !min-h-40 w-full resize-y break-all text-xs leading-6"
                aria-label={t('生成分享码')}
                value={shareCode}
              />
            )}
          </div>
          <div className="flex flex-col gap-3 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
            <h3 className="text-sm font-medium">{t('导入别人的分享码')}</h3>
            <textarea
              className="input !min-h-32 w-full resize-y break-all text-xs leading-6"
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
      </section>
    </div>
  );
}
