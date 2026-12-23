import { t } from '../../core/i18n';
import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { useNavProgress } from '../lib/nav-progress';
import { serializeBookmarkListHtml } from '../../core/importexport';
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
import { undoAll } from '../lib/undo-many';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, findChildFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { snapshotBeforeChange } from '../lib/autoSnapshot';
import { PageHeader } from '../components/PageHeader';
import { ThreeState } from '../components/ThreeState';

function parseScope(value: string): ShareScope {
  if (value.startsWith('folder:')) return { type: 'folder', folderId: value.slice('folder:'.length) };
  if (value.startsWith('tag:')) return { type: 'tag', tag: value.slice('tag:'.length) };
  return { type: 'all' };
}

export function SharePage() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [scopeValue, setScopeValue] = useState('all');
  const [shareOutput, setShareOutput] = useState<string | null>(null);
  const [shareInput, setShareInput] = useState('');
  const [shareItems, setShareItems] = useState<ShareItem[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [dest, setDest] = useState('__new__');
  const [withTags, setWithTags] = useState(true);
  const [importing, setImporting] = useState(false);
  useNavProgress('share', importing ? 'busy' : null);

  const scope = useMemo(() => parseScope(scopeValue), [scopeValue]);
  const scopeResult = useMemo(() => collectShareItems(index, meta, scope), [index, meta, scope]);
  const existingKeys = useMemo(() => new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean)), [index]);
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const entry of Object.values(meta)) for (const tag of entry.tags ?? []) set.add(tag);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [meta]);
  const folders = useMemo(() => [...index.folders].sort((a, b) => a.path.localeCompare(b.path)), [index]);

  const existingCount = useMemo(
    () => (shareItems ? shareItems.filter((it) => { const k = urlKey(it.url); return k !== null && existingKeys.has(k); }).length : 0),
    [shareItems, existingKeys],
  );
  const newSelected = useMemo(() => {
    if (!shareItems) return 0;
    let n = 0;
    for (const i of selected) {
      const k = urlKey(shareItems[i].url);
      if (!k || !existingKeys.has(k)) n++;
    }
    return n;
  }, [shareItems, selected, existingKeys]);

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
      const def = new Set<number>();
      items.forEach((it, i) => {
        const k = urlKey(it.url);
        if (!k || !existingKeys.has(k)) def.add(i);
      });
      setSelected(def);
      pushToast(t('解析出 {v0} 条书签', { v0: items.length }));
    } catch {
      setShareItems(null);
      setSelected(new Set());
      pushToast(t('分享码或文本清单无效'));
    }
  };

  const toggleSel = (i: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  const selectAll = () => {
    if (shareItems) setSelected(new Set(shareItems.map((_, i) => i)));
  };

  const selectNewOnly = () => {
    if (!shareItems) return;
    const next = new Set<number>();
    shareItems.forEach((it, i) => {
      const k = urlKey(it.url);
      if (!k || !existingKeys.has(k)) next.add(i);
    });
    setSelected(next);
  };

  const doShareImport = () => {
    if (!shareItems) return;
    const targets = shareItems.filter((_, i) => selected.has(i));
    if (targets.length === 0) {
      pushToast(t('请选择要导入的书签'));
      return;
    }
    const destLabel = dest === '__new__' ? t('新建文件夹「导入的书签」') : (index.foldersById.get(dest)?.path ?? '');
    askConfirm(t('导入 {v0} 个书签到「{v1}」？导入前会自动创建恢复点。', { v0: targets.length, v1: destLabel }), () => {
      setImporting(true);
      void (async () => {
        await snapshotBeforeChange('导入书签前');
        const barId = await firstRootFolderId();
        const affected: { bookmarkId?: string; folderId?: string; before: unknown; after: unknown }[] = [];
        let rootFolder: string;
        if (dest === '__new__') {
          const rootName = t('导入的书签');
          const found = await findChildFolder(barId, rootName);
          if (found) {
            rootFolder = found;
          } else {
            rootFolder = await createFolder(barId, rootName);
            affected.push({ folderId: rootFolder, before: { parentId: barId, title: rootName, isFolder: true }, after: null });
          }
        } else {
          rootFolder = dest;
        }
        let imported = 0;
        for (const item of targets) {
          const id = await createBookmark(rootFolder, item.title, item.url);
          imported++;
          affected.push({ bookmarkId: id, before: null, after: { url: item.url, title: item.title } });
        }
        const tagAffected: { before: { urlKey: string; tags: string[] }; after: { urlKey: string; tags: string[] } }[] = [];
        let tagOpId: string | null = null;
        if (withTags) {
          const incoming = new Map<string, string[]>();
          for (const item of targets) {
            const key = urlKey(item.url);
            if (!key || item.tags.length === 0) continue;
            incoming.set(key, [...new Set([...(incoming.get(key) ?? []), ...item.tags])]);
          }
          if (incoming.size > 0) {
            await useAppStore.getState().updateMeta((prev) => {
              const next = { ...prev };
              for (const [key, tags] of incoming) {
                const entry = next[key] ?? {};
                const before = entry.tags ?? [];
                const after = [...new Set([...before, ...tags])];
                if (JSON.stringify(before) === JSON.stringify(after)) continue;
                next[key] = { ...entry, tags: after };
                tagAffected.push({ before: { urlKey: key, tags: before }, after: { urlKey: key, tags: after } });
              }
              return tagAffected.length > 0 ? next : prev;
            });
            if (tagAffected.length > 0) {
              const tagRec = {
                id: newOpId(),
                at: Date.now(),
                action: 'tag' as const,
                summary: t('导入分享码时写入标签 {v0} 条', { v0: tagAffected.length }),
                affected: tagAffected,
              };
              tagOpId = tagRec.id;
              await pushOp(tagRec);
              await pushAudit({ at: Date.now(), action: 'tag', count: tagAffected.length, summary: tagRec.summary });
            }
          }
        }
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'import' as const,
          summary: t('导入分享码 {v0} 个书签', { v0: imported }),
          affected,
        };
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'import', count: imported, summary: rec.summary });
        await reload();
        setShareItems(null);
        setSelected(new Set());
        setShareInput('');
        const undoIds = tagOpId ? [tagOpId, rec.id] : [rec.id];
        pushToast(t('已导入分享码 {v0} 个书签', { v0: imported }), { label: t('撤销'), run: () => void undoAll(undoIds) }, t('已自动创建恢复点，可在「备份与恢复」还原'));
      })()
        .catch((err) => pushToast(t('失败：') + (err instanceof Error ? err.message : String(err))))
        .finally(() => setImporting(false));
    });
  };

  return (
    <div className="page">
      <PageHeader title={t('离线分享码')} subtitle={t('把书签压成一串文本发给别人，纯本地不上传')} />
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
      <section className="card">
        <div className="card-body flex flex-col gap-6">
          <p className="text-xs leading-5 text-[var(--text-3)]">
            {t('先选分享范围，再生成分享码、复制文本清单或导出书签文件；自动跳过内网地址、带登录凭据与已忽略书签，并去掉跟踪参数。')}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              <span className="text-xs text-[var(--text-3)]">{t('分享范围')}</span>
              <select className="input min-w-0 w-full max-w-full text-sm sm:w-auto sm:min-w-56 sm:max-w-96" value={scopeValue} onChange={(e) => setScopeValue(e.target.value)} aria-label={t('分享范围')}>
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
              aria-label={t('粘贴分享码或文本清单')}
              placeholder={t('粘贴分享码或文本清单')}
              value={shareInput}
              onChange={(e) => setShareInput(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn btn-sm" disabled={!shareInput.trim()} onClick={() => void doParseShareCode()}>
                {t('解析分享码')}</button>
              {shareItems && (
                <span className="text-xs text-[var(--text-3)]">
                  {t('共 {v0} 条，已存在 {v1} 条', { v0: shareItems.length, v1: existingCount })}</span>
              )}
            </div>
            {shareItems && (
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="btn btn-sm" onClick={selectAll}>
                    {t('全选')}</button>
                  <button type="button" className="btn btn-sm" onClick={selectNewOnly}>
                    {t('只选新增')}</button>
                  <button type="button" className="btn btn-sm" onClick={() => setSelected(new Set())}>
                    {t('取消全选')}</button>
                </div>
                <div className="panel max-h-64 overflow-y-auto">
                  {shareItems.slice(0, 200).map((it, i) => {
                    const key = urlKey(it.url);
                    const exists = key !== null && existingKeys.has(key);
                    return (
                      <label key={i} className="row cursor-pointer !py-2">
                        <input
                          type="checkbox"
                          className="accent-[var(--accent)]"
                          checked={selected.has(i)}
                          onChange={() => toggleSel(i)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{it.title || it.url}</span>
                          <span className="block truncate text-xs text-[var(--text-3)]">
                            {it.url}{it.tags.length > 0 ? ` · ${it.tags.join(' / ')}` : ''}
                          </span>
                        </span>
                        <span className={`badge shrink-0 ${exists ? 'badge-accent' : 'badge-ok'}`}>
                          {exists ? t('已存在') : t('新增')}</span>
                      </label>
                    );
                  })}
                </div>
                {shareItems.length > 200 && (
                  <span className="text-xs text-[var(--text-3)]">
                    {t('仅显示前 {v0} 条，共 {v1} 条', { v0: 200, v1: shareItems.length })}</span>
                )}
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="flex items-center gap-2">
                    <span className="text-[var(--text-3)]">{t('导入位置')}</span>
                    <select className="input min-w-0 max-w-full text-sm sm:max-w-72" aria-label={t('导入位置')} value={dest} onChange={(e) => setDest(e.target.value)}>
                      <option value="__new__">{t('新建文件夹「导入的书签」')}</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.path}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" className="accent-[var(--accent)]" checked={withTags} onChange={(e) => setWithTags(e.target.checked)} />
                    {t('同时导入标签')}
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[var(--text-3)]">
                    {t('已选 {v0} 条（新增 {v1}，已存在 {v2}）', {
                      v0: selected.size,
                      v1: newSelected,
                      v2: selected.size - newSelected,
                    })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary ml-auto"
                    disabled={selected.size === 0 || importing}
                    onClick={doShareImport}
                  >
                    {t('导入 {v0} 条', { v0: selected.size })}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
      </ThreeState>
    </div>
  );
}
