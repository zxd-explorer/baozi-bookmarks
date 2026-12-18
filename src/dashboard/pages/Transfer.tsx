import { useRef, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { exportJson, parseBookmarksHtml, previewImport, serializeBookmarksHtml, type ParsedNode } from '../../core/importexport';
import { urlKey } from '../../core/url';
import { buildMarkdownReport } from '../../core/report';
import { addSnapshot } from '../../core/snapshots';
import { newOpId } from '../../core/undo';
import { downloadText } from '../lib/download';
import { createBookmark, createFolder, firstRootFolderId } from '../lib/chrome-bookmarks';
import { createSnapshotNow, restoreSnapshot } from '../lib/snapshot-ops';
import { ThreeState } from '../components/ThreeState';
import type { Snapshot } from '../../core/types';

export function Transfer() {
  const index = useAppStore((s) => s.index);
  const tree = useAppStore((s) => s.tree);
  const meta = useAppStore((s) => s.meta);
  const snapshots = useAppStore((s) => s.snapshots);
  const ops = useAppStore((s) => s.ops);
  const audit = useAppStore((s) => s.audit);
  const setSnapshots = useAppStore((s) => s.setSnapshots);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const reload = useAppStore((s) => s.reload);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const fileRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedNode[] | null>(null);
  const [onlyNew, setOnlyNew] = useState(true);

  const preview = parsed ? previewImport(parsed, index) : null;

  const onHtmlFile = async (file: File) => {
    const html = await file.text();
    const nodes = parseBookmarksHtml(html);
    if (nodes.length === 0) {
      pushToast('这个文件里没有书签');
      return;
    }
    setParsed(nodes);
  };

  const doImport = () => {
    if (!parsed || !preview) return;
    askConfirm(`导入 ${onlyNew ? preview.newCount : preview.total} 个书签到「导入的书签」？`, () => {
      void (async () => {
        const barId = await firstRootFolderId();
        const rootFolder = await createFolder(barId, '导入的书签');
        const affected: { bookmarkId?: string; before: unknown; after: unknown }[] = [];
        const existingKeys = new Set(index.bookmarks.map((b) => b.urlKey).filter(Boolean));
        const walk = async (nodes: ParsedNode[], parentId: string): Promise<void> => {
          for (const node of nodes) {
            if (node.url) {
              const key = urlKey(node.url);
              if (onlyNew && key && existingKeys.has(key)) continue;
              const id = await createBookmark(parentId, node.title, node.url);
              affected.push({ bookmarkId: id, before: null, after: { url: node.url, title: node.title } });
            } else if (node.children) {
              const folderId = await createFolder(parentId, node.title);
              await walk(node.children, folderId);
            }
          }
        };
        await walk(parsed, rootFolder);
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
      await setMeta(merged);
      pushToast('已合并标签和备注');
    } catch {
      pushToast('JSON 解析失败');
    }
  };

  const takeSnapshot = async () => {
    const snap = await createSnapshotNow(tree, meta, index.bookmarks.length);
    await setSnapshots(addSnapshot(snapshots, snap));
    pushToast('已创建恢复点');
  };

  const restore = (snap: Snapshot) => {
    askConfirm(`用 ${new Date(snap.createdAt).toLocaleString('zh-CN')} 的恢复点替换当前书签树？会先自动备份当前状态。`, () => {
      void (async () => {
        const current = await createSnapshotNow(tree, meta, index.bookmarks.length);
        await setSnapshots(addSnapshot(snapshots, current));
        const nextMeta = await restoreSnapshot(snap, meta);
        await setMeta(nextMeta);
        await reload();
        await pushAudit({ at: Date.now(), action: 'restore', count: snap.bookmarkCount, summary: `从恢复点恢复（${new Date(snap.createdAt).toLocaleString('zh-CN')}）` });
        pushToast('已从恢复点恢复');
      })();
    });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-4 text-xl font-bold">导入导出</h1>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <section className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">导入书签</h2>
            <p className="mb-2 text-xs text-[var(--muted)]">选浏览器导出的 HTML 文件，导入到「导入的书签」目录，可在操作记录里撤销。</p>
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
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn" onClick={() => fileRef.current?.click()}>
                选择 HTML 文件
              </button>
              {preview && (
                <>
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
                    只导入没有的
                  </label>
                  <span className="text-xs text-[var(--muted)]">
                    共 {preview.total} 条，已存在 {preview.existing} 条
                  </span>
                  <button className="btn btn-primary" onClick={doImport}>
                    导入 {onlyNew ? preview.newCount : preview.total} 条
                  </button>
                </>
              )}
            </div>
          </section>

          <section className="card p-4">
            <h2 className="mb-2 text-sm font-semibold">导出</h2>
            <div className="flex flex-wrap gap-2">
              <button
                className="btn"
                onClick={() => downloadText('包子书签.html', serializeBookmarksHtml(index), 'text/html')}
              >
                导出 HTML
              </button>
              <button
                className="btn"
                onClick={() => downloadText('包子书签.json', exportJson(index, meta), 'application/json')}
              >
                导出 JSON（含标签）
              </button>
              <button
                className="btn"
                onClick={() => downloadText('包子书签报告.md', buildMarkdownReport({ index, meta, broken: index.bookmarks.filter((b) => meta[b.urlKey]?.check?.status === 'dead').length }), 'text/markdown')}
              >
                导出整理报告
              </button>
              <button className="btn" onClick={() => jsonRef.current?.click()}>
                合并 JSON 标签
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
          </section>
        </div>

        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">恢复点（{snapshots.length}）</h2>
            <button className="btn" onClick={() => void takeSnapshot()}>
              立即创建恢复点
            </button>
          </div>
          {snapshots.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">还没有恢复点。</p>
          ) : (
            <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
              {snapshots.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span>
                    {new Date(s.createdAt).toLocaleString('zh-CN')} · {s.bookmarkCount} 个书签
                  </span>
                  <button className="btn" onClick={() => restore(s)}>
                    恢复
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold">操作记录（{ops.length}）</h2>
          {ops.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">还没有操作记录。</p>
          ) : (
            <div className="card max-h-72 divide-y overflow-auto" style={{ borderColor: 'var(--line)' }}>
              {ops.map((op) => (
                <div key={op.id} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className={op.undone ? 'text-[var(--muted)] line-through' : ''}>
                    {new Date(op.at).toLocaleString('zh-CN')} · {op.summary}
                  </span>
                  {!op.undone && (
                    <button
                      className="btn"
                      onClick={() => {
                        askConfirm(`撤销「${op.summary}」？`, () => {
                          void undo(op.id).then(() => pushToast('已撤销'));
                        });
                      }}
                    >
                      撤销
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold">审计日志（{audit.length}）</h2>
          <div className="card max-h-48 divide-y overflow-auto text-xs text-[var(--muted)]" style={{ borderColor: 'var(--line)' }}>
            {audit.slice(0, 50).map((a, i) => (
              <div key={i} className="px-4 py-1.5">
                {new Date(a.at).toLocaleString('zh-CN')} · {a.action} · {a.summary}
              </div>
            ))}
          </div>
        </section>
      </ThreeState>
    </div>
  );
}

