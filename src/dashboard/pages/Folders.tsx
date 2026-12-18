import { useMemo } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { findEmptyFolders, findSingleBookmarkFolders } from '../../core/folder';
import { barRootFolder, barTopLevelCount, isBarPolluted, BAR_LIMIT } from '../../core/pollute';
import { planFlatten } from '../../core/flatten';
import { removeFolderTree } from '../lib/chrome-bookmarks';
import { moveBookmarksWithRecord, tagBookmarksWithRecord } from '../lib/ops';
import { newOpId } from '../../core/undo';
import { ThreeState } from '../components/ThreeState';

export function Folders() {
  const index = useAppStore((s) => s.index);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const pushOp = useAppStore((s) => s.pushOp);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);

  const emptyFolders = useMemo(() => findEmptyFolders(index), [index]);
  const singleFolders = useMemo(() => findSingleBookmarkFolders(index), [index]);
  const flattenMoves = useMemo(() => planFlatten(index), [index]);
  const meta = useAppStore((s) => s.meta);
  const setMeta = useAppStore((s) => s.setMeta);
  const barCount = barTopLevelCount(index);
  const polluted = isBarPolluted(index);
  const barRoot = barRootFolder(index);

  const deleteEmpty = (ids: string[], labels: string[]) => {
    askConfirm(`删除 ${ids.length} 个空文件夹？可在操作记录里撤销。`, () => {
      void (async () => {
        const affected = ids.map((id, i) => {
          const f = emptyFolders.find((x) => x.id === id);
          return {
            parentId: f?.parentId,
            before: { parentId: f?.parentId ?? '', title: f?.title ?? labels[i], isFolder: true },
            after: null,
          };
        });
        for (const id of ids) await removeFolderTree(id);
        const rec = {
          id: newOpId(),
          at: Date.now(),
          action: 'delete' as const,
          summary: `删除 ${ids.length} 个空文件夹`,
          affected,
        };
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'delete', count: ids.length, summary: rec.summary });
        await reload();
        pushToast(`已删除 ${ids.length} 个空文件夹`);
      })();
    });
  };

  const mergeSingle = (folderId: string, parentId: string) => {
    const bookmark = index.bookmarks.find((b) => b.folderId === folderId);
    const folder = index.foldersById.get(folderId);
    if (!bookmark || !folder) return;
    askConfirm('把这条书签移到上级目录并删掉空出来的文件夹？', () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord([bookmark], parentId);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: 1, summary: rec.summary });
        await removeFolderTree(folderId).catch(() => {});
        await pushOp({
          id: newOpId(),
          at: Date.now(),
          action: 'delete',
          summary: `删除空文件夹「${folder.title}」`,
          affected: [{ before: { parentId: folder.parentId, title: folder.title, isFolder: true }, after: null }],
        });
        await reload();
        pushToast('已合并到上级目录');
      })();
    });
  };

  const archiveBar = () => {
    if (!barRoot) return;
    const other = index.folders.find((f) => f.depth === 0 && f.id !== barRoot.id);
    if (!other) {
      pushToast('找不到其他书签目录');
      return;
    }
    const barBookmarks = index.bookmarks.filter((b) => b.folderId === barRoot.id);
    if (barBookmarks.length === 0) {
      pushToast('书签栏顶层没有散落书签');
      return;
    }
    askConfirm(`把书签栏顶层的 ${barBookmarks.length} 条书签移到「${other.title}」？`, () => {
      void (async () => {
        const rec = await moveBookmarksWithRecord(barBookmarks, other.id);
        await pushOp(rec);
        await pushAudit({ at: Date.now(), action: 'move', count: barBookmarks.length, summary: rec.summary });
        await reload();
        pushToast(`已归档 ${barBookmarks.length} 条`);
      })();
    });
  };

  const applyFlatten = () => {
    if (flattenMoves.length === 0) return;
    askConfirm(`把 ${flattenMoves.length} 条深层书签拍平到顶层目录，并用原文件夹名打标签？`, () => {
      void (async () => {
        let nextMeta = { ...meta };
        const byTarget = new Map<string, typeof flattenMoves>();
        for (const mv of flattenMoves) {
          const list = byTarget.get(mv.toFolderId) ?? [];
          list.push(mv);
          byTarget.set(mv.toFolderId, list);
        }
        for (const [toFolderId, moves] of byTarget) {
          const rec = await moveBookmarksWithRecord(moves.map((m) => m.bookmark), toFolderId);
          await pushOp(rec);
          for (const mv of moves) {
            const res = await tagBookmarksWithRecord([mv.bookmark], nextMeta, mv.tag);
            nextMeta = res.meta;
            await pushOp(res.record);
          }
        }
        await setMeta(nextMeta);
        await reload();
        await pushAudit({ at: Date.now(), action: 'flatten', count: flattenMoves.length, summary: `拍平 ${flattenMoves.length} 条深层书签` });
        pushToast(`已拍平 ${flattenMoves.length} 条书签`);
      })();
    });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-xl font-bold">文件夹</h1>
      <p className="mb-4 text-xs text-[var(--muted)]">空文件夹、只有一条书签的文件夹、书签栏污染，都在这里处理。</p>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        {polluted && (
          <div className="card mb-4 flex items-center justify-between p-4" style={{ borderColor: 'var(--seal)' }}>
            <div>
              <div className="text-sm font-semibold" style={{ color: 'var(--seal)' }}>
                书签栏顶层有 {barCount} 条，超过建议上限 {BAR_LIMIT}
              </div>
              <div className="mt-1 text-xs text-[var(--muted)]">把散落在书签栏的书签归档到「其他书签」，书签栏会清爽很多。</div>
            </div>
            <button className="btn btn-primary shrink-0" onClick={archiveBar}>
              批量归档
            </button>
          </div>
        )}

        <section className="mb-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">空文件夹（{emptyFolders.length}）</h2>
            {emptyFolders.length > 0 && (
              <button
                className="btn btn-danger"
                onClick={() => deleteEmpty(emptyFolders.map((f) => f.id), emptyFolders.map((f) => f.path))}
              >
                全部删除
              </button>
            )}
          </div>
          {emptyFolders.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">没有空文件夹。</p>
          ) : (
            <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
              {emptyFolders.map((f) => (
                <div key={f.id} className="flex items-center justify-between px-4 py-2">
                  <span className="text-sm">{f.path}</span>
                  <button className="btn btn-danger" onClick={() => deleteEmpty([f.id], [f.path])}>
                    删除
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">只有一条书签的文件夹（{singleFolders.length}）</h2>
          {singleFolders.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">没有需要合并的文件夹。</p>
          ) : (
            <div className="card divide-y" style={{ borderColor: 'var(--line)' }}>
              {singleFolders.map((f) => (
                <div key={f.id} className="flex items-center justify-between px-4 py-2">
                  <span className="text-sm">{f.path}</span>
                  <button className="btn" onClick={() => mergeSingle(f.id, f.parentId)}>
                    合并到上级
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">拍平深层目录（{flattenMoves.length}）</h2>
            {flattenMoves.length > 0 && (
              <button className="btn btn-primary" onClick={applyFlatten}>
                拍平到顶层
              </button>
            )}
          </div>
          <p className="text-xs text-[var(--muted)]">把嵌套两层及更深的书签移回顶层目录，并用原文件夹名打标签。执行前会确认，可撤销。</p>
        </section>
      </ThreeState>
    </div>
  );
}
