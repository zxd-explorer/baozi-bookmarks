import { useState } from 'react';
import { History, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { addSnapshot, snapshotFromIndex } from '../../core/snapshots';
import { restoreSnapshot } from '../lib/snapshot-ops';
import { PageHeader } from '../components/PageHeader';
import { Section } from '../components/Guide';
import { EmptyState } from '../components/EmptyState';
import type { Snapshot } from '../../core/types';

export function SafetyPage() {
  const index = useAppStore((s) => s.index);
  const tree = useAppStore((s) => s.tree);
  const meta = useAppStore((s) => s.meta);
  const snapshots = useAppStore((s) => s.snapshots);
  const ops = useAppStore((s) => s.ops);
  const audit = useAppStore((s) => s.audit);
  const setSnapshots = useAppStore((s) => s.setSnapshots);
  const setMeta = useAppStore((s) => s.setMeta);
  const pushAudit = useAppStore((s) => s.pushAudit);
  const undo = useAppStore((s) => s.undo);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const [busy, setBusy] = useState(false);

  const takeSnapshot = async () => {
    const recent = ops.filter((o) => !o.undone).slice(0, 10).map((o) => o.summary);
    const snap = snapshotFromIndex(index, meta, tree, '手动创建', ['手动创建', ...recent]);
    await setSnapshots(addSnapshot(snapshots, snap));
    pushToast('已创建恢复点');
  };

  const restore = (snap: Snapshot) => {
    askConfirm(`用 ${new Date(snap.createdAt).toLocaleString('zh-CN')} 的恢复点替换当前书签树？会先自动备份当前状态。`, () => {
      void (async () => {
        setBusy(true);
        try {
          const current = snapshotFromIndex(index, meta, tree, '恢复前自动备份', ['恢复前自动备份']);
          await setSnapshots(addSnapshot(snapshots, current));
          const nextMeta = await restoreSnapshot(snap, meta);
          await setMeta(nextMeta);
          await reload();
          await pushAudit({
            at: Date.now(),
            action: 'restore',
            count: snap.bookmarkCount,
            summary: `从恢复点恢复（${new Date(snap.createdAt).toLocaleString('zh-CN')}）`,
          });
          pushToast('已从恢复点恢复');
        } finally {
          setBusy(false);
        }
      })();
    }, true);
  };

  const removeSnapshot = (snap: Snapshot) => {
    askConfirm('删除这份恢复点？', () => {
      void setSnapshots(snapshots.filter((s) => s.id !== snap.id));
    }, true);
  };

  return (
    <div className="page">
      <PageHeader title="恢复与撤销" subtitle="操作记录、恢复点与系统日志">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void takeSnapshot()}>
          <Save size={14} strokeWidth={1.75} aria-hidden />
          创建恢复点
        </button>
      </PageHeader>

      <Section title={`可撤销操作记录 ${ops.length} 条`}>
        {ops.length === 0 ? (
          <EmptyState icon={History} title="还没有操作记录" />
        ) : (
          <div className="panel max-h-80 overflow-auto">
            {ops.map((op) => (
              <div key={op.id} className="row">
                <span className={`text-sm ${op.undone ? 'text-[var(--text-3)] line-through' : ''}`}>
                  {new Date(op.at).toLocaleString('zh-CN')}，{op.summary}
                </span>
                {!op.undone && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      askConfirm(`撤销「${op.summary}」？`, () => {
                        void undo(op.id)
                          .then(() => pushToast('已撤销'))
                          .catch((err) => pushToast(`撤销失败：${err instanceof Error ? err.message : String(err)}`));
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
      </Section>

      <Section title={`恢复点 ${snapshots.length} 份`}>
        {snapshots.length === 0 ? (
          <EmptyState icon={Save} title="还没有恢复点" desc="大整理前建议先创建一份" />
        ) : (
          <div className="panel max-h-80 overflow-auto">
            {snapshots.map((s) => (
              <div key={s.id} className="row">
                <span className="min-w-0 text-sm">
                  <span className="block truncate">
                    {new Date(s.createdAt).toLocaleString('zh-CN')}，{s.bookmarkCount} 个书签
                  </span>
                  {s.summary && <span className="block text-xs text-[var(--text-3)]">{s.summary}</span>}
                  {s.changes && s.changes.length > 0 && (
                    <details className="mt-1 text-xs text-[var(--text-3)]">
                      <summary className="cursor-pointer">变更明细 {s.changes.length} 条</summary>
                      <ul className="mt-1 list-disc pl-4">
                        {s.changes.map((c, i) => (
                          <li key={i}>{c}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => restore(s)}>
                    <RotateCcw size={13} aria-hidden />
                    恢复
                  </button>
                  <button type="button" className="icon-btn" aria-label="删除恢复点" onClick={() => removeSnapshot(s)}>
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="系统日志（高级）">
        <details>
          <summary className="cursor-pointer text-sm text-[var(--text-2)]">展开查看 {audit.length} 条</summary>
          <div className="panel mt-3 max-h-48 overflow-auto">
            {audit.length === 0 && <p className="p-3 text-xs text-[var(--text-3)]">暂无日志</p>}
            {audit.slice(0, 50).map((a, i) => (
              <div key={i} className="row !py-1.5 text-xs text-[var(--text-3)]">
                {new Date(a.at).toLocaleString('zh-CN')}，{a.action}，{a.summary}
              </div>
            ))}
          </div>
        </details>
      </Section>
    </div>
  );
}
