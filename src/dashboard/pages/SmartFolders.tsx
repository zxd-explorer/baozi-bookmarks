import { t, tn } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { Download, FolderSearch, Info, Tag, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { createSmartFolder, evaluateSmartFolder } from '../../core/smart-folders';
import { serializeBookmarkListHtml } from '../../core/importexport';
import { downloadText } from '../lib/download';
import { moveBookmarksWithRecord, tagBookmarksWithRecord, deleteBookmarksWithRecord } from '../lib/ops';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { ThreeState } from '../components/ThreeState';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { EmptyState } from '../components/EmptyState';

export function SmartFolders() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const smartFolders = useAppStore((s) => s.smartFolders);
  const setSmartFolders = useAppStore((s) => s.setSmartFolders);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const undo = useAppStore((s) => s.undo);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const setRoute = useUiStore((s) => s.setRoute);
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [tag, setTag] = useState('');
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [moveTarget, setMoveTarget] = useState<Record<string, string>>({});
  const [batchTag, setBatchTag] = useState<Record<string, string>>({});

  const folders = useMemo(() => index.folders.filter((f) => f.depth >= 0), [index]);
  const results = useMemo(
    () => smartFolders.map((sf) => ({ folder: sf, items: evaluateSmartFolder(sf, index, meta) })),
    [smartFolders, index, meta],
  );

  const buildQuery = () =>
    [domain.trim() && `site:${domain.trim()}`, tag.trim() && `tag:${tag.trim()}`, keyword.trim(), status].filter(Boolean).join(' ');

  const saveFromBuilder = async () => {
    const q = buildQuery();
    if (!name.trim() || !q) {
      pushToast(t('名称和至少一个条件要填'));
      return;
    }
    await setSmartFolders([...smartFolders, createSmartFolder(name.trim(), q)]);
    setName('');
    setDomain('');
    setTag('');
    setKeyword('');
    setStatus('');
    pushToast(t('智能文件夹已保存'));
  };

  const exportSet = (folderName: string, items: { title: string; url: string }[]) => {
    downloadText(t('包子书签-{v0}.html', { v0: folderName }), serializeBookmarkListHtml(items), 'text/html');
    pushToast(t('已导出 {v0} 条', { v0: items.length }));
  };

  const batchMove = async (folderId: string, targets: typeof index.bookmarks) => {
    const to = moveTarget[folderId];
    const target = folders.find((f) => f.id === to);
    if (!target || targets.length === 0) return;
    askConfirm(t('把 {v0} 条书签移到「{v1}」？', { v0: targets.length, v1: target.path }), () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord(targets, target.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: targets.length, summary: rec.summary });
        await reload();
        pushToast(tn(targets.length, '已移动 {v0} 条'), { label: t('撤销'), run: () => void undo(rec.id) });
      })();
    });
  };

  const batchTagApply = async (folderId: string, targets: typeof index.bookmarks) => {
    const value = (batchTag[folderId] ?? '').trim();
    if (!value || targets.length === 0) return;
    const res = await tagBookmarksWithRecord(targets, useAppStore.getState().meta, value);
    await setMeta(res.meta);
    await pushOp(res.record);
    await pushAudit({ at: Date.now(), action: 'tag', count: res.record.affected.length, summary: res.record.summary });
    setBatchTag({ ...batchTag, [folderId]: '' });
    pushToast(t('已给 {v0} 条打标签「{v1}」', { v0: res.record.affected.length, v1: value }), { label: t('撤销'), run: () => void undo(res.record.id) });
  };

  const batchDelete = (folderName: string, targets: typeof index.bookmarks) => {
    if (targets.length === 0) return;
    askConfirm(t('删除「{v0}」里的 {v1} 条书签？删除前会自动创建恢复点。', { v0: folderName, v1: targets.length }), () => {
      void (async () => {
        await snapshotBeforeChange('智能文件夹批量删除前');
        const rec = await deleteBookmarksWithRecord(targets);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: targets.length, summary: rec.summary });
        await reload();
        pushToast(tn(targets.length, '已删除 {v0} 条'), { label: t('撤销'), run: () => void undo(rec.id) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })();
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title={t('智能文件夹')} subtitle={t('保存搜索条件，随时查看结果')} />
      <div className="notice text-sm">
        <span className="flex items-start gap-2 leading-6">
          <Info size={16} strokeWidth={1.75} className="mt-1 shrink-0" aria-hidden />
          <span>
            {t('智能文件夹是一组保存下来的搜索条件，比如「GitHub 收藏」就是网址包含 github.com。建好后会实时列出符合条件的书签，可以导出、批量移动、打标签或删除这些书签；删除这个集合本身不会删除书签。')}</span>
        </span>
      </div>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <Section title={t('新建智能文件夹')}>
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('名称')}</span>
              <input className="input max-w-64" placeholder={t('例如 GitHub 收藏')} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('域名包含')}</span>
                <input className="input" placeholder="github.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('标签包含')}</span>
                <input className="input" placeholder={t('开发')} value={tag} onChange={(e) => setTag(e.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('标题关键词')}</span>
                <input className="input" placeholder={t('教程')} value={keyword} onChange={(e) => setKeyword(e.target.value)} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('状态')}</span>
                <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">{t('不限')}</option>
                  <option value="is:untagged">{t('未归类')}</option>
                  <option value="is:dup">{t('重复')}</option>
                  <option value="is:dead">{t('失效')}</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-[var(--text-3)]">{t('生成条件：')}{buildQuery() || t('（空）')}</span>
              <button type="button" className="btn btn-primary" onClick={() => void saveFromBuilder()}>
                {t('保存')}</button>
            </div>
          </div>
        </Section>

        {results.length === 0 ? (
          <EmptyState icon={FolderSearch} title={t('还没有智能文件夹')} desc={t('在上面填名称和条件保存一个')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
        ) : (
          results.map(({ folder, items }) => (
            <Section
              key={folder.id}
              title={t('{v0}（{v1} 条）', { v0: folder.name, v1: items.length })}
              action={
                <>
                  <button type="button" className="btn btn-sm" onClick={() => exportSet(folder.name, items)} disabled={items.length === 0}>
                    <Download size={13} aria-hidden />
                    {t('导出')}</button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() =>
                      askConfirm(t('删除智能文件夹「{v0}」？', { v0: folder.name }), () => {
                        void setSmartFolders(smartFolders.filter((x) => x.id !== folder.id));
                      }, true)
                    }
                  >
                    <Trash2 size={13} aria-hidden />
                    {t('删除这个集合')}</button>
                </>
              }
            >
              {items.length === 0 ? (
                <EmptyState icon={FolderSearch} title={t('没有符合条件的书签')} action={{ label: t('去总览'), onClick: () => setRoute('overview') }} />
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <select
                      className="input max-w-44 py-1 text-xs min-h-9 sm:min-h-[30px] sm:py-1"
                      value={moveTarget[folder.id] ?? ''}
                      onChange={(e) => setMoveTarget({ ...moveTarget, [folder.id]: e.target.value })}
                      aria-label={t('批量移动到')}
                    >
                      <option value="">{t('移到文件夹…')}</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.path}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!moveTarget[folder.id]}
                      onClick={() => void batchMove(folder.id, items)}
                    >
                      {t('移动全部')}</button>
                    <input
                      className="input max-w-32 py-1 text-xs min-h-9 sm:min-h-[30px] sm:py-1"
                      aria-label={t('标签名')}
                      placeholder={t('标签名')}
                      value={batchTag[folder.id] ?? ''}
                      onChange={(e) => setBatchTag({ ...batchTag, [folder.id]: e.target.value })}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!(batchTag[folder.id] ?? '').trim()}
                      onClick={() => void batchTagApply(folder.id, items)}
                    >
                      <Tag size={13} aria-hidden />
                      {t('打标签')}</button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => batchDelete(folder.name, items)}>
                      <Trash2 size={13} aria-hidden />
                      {t('删除这些书签')}</button>
                  </div>
                  <div className="panel">
                    {items.slice(0, 50).map((b) => (
                      <div key={b.id} className="row !py-2">
                        <div className="min-w-0 flex-1">
                          <a
                            href={b.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block truncate text-sm hover:text-[var(--accent-ink)] hover:underline"
                          >
                            {b.title || b.url}
                          </a>
                          <div className="truncate text-xs text-[var(--text-3)]" title={b.url}>
                            {b.url}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-[var(--text-3)]">{b.folderPath}</span>
                      </div>
                    ))}
                    {items.length > 50 && <p className="p-2 text-xs text-[var(--text-3)]">{t('其余 {v0} 条未显示', { v0: items.length - 50 })}</p>}
                  </div>
                </>
              )}
            </Section>
          ))
        )}
      </ThreeState>
    </div>
  );
}
