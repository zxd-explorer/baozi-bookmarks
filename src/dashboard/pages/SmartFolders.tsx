import { useMemo, useState } from 'react';
import { useAppStore } from '../store/app';
import { useUiStore } from '../store/ui';
import { createSmartFolder, evaluateSmartFolder } from '../../core/smart-folders';
import { ThreeState } from '../components/ThreeState';

export function SmartFolders() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const smartFolders = useAppStore((s) => s.smartFolders);
  const setSmartFolders = useAppStore((s) => s.setSmartFolders);
  const loading = useAppStore((s) => s.loading);
  const error = useAppStore((s) => s.error);
  const reload = useAppStore((s) => s.reload);
  const pushToast = useUiStore((s) => s.pushToast);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');

  const results = useMemo(
    () => smartFolders.map((sf) => ({ folder: sf, items: evaluateSmartFolder(sf, index, meta) })),
    [smartFolders, index, meta],
  );

  const add = async () => {
    if (!name.trim() || !query.trim()) {
      pushToast('名称和条件都要填');
      return;
    }
    await setSmartFolders([...smartFolders, createSmartFolder(name.trim(), query.trim())]);
    setName('');
    setQuery('');
    pushToast('智能文件夹已保存');
  };

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-1 text-xl font-bold">智能文件夹</h1>
      <p className="mb-4 text-xs text-[var(--muted)]">
        保存一条搜索条件，以后随时点开看结果。支持 site:、folder:、tag:、is:dead、is:dup、is:untagged。
      </p>
      <ThreeState loading={loading} error={error} empty={false} onRetry={() => void reload()}>
        <div className="card mb-4 flex flex-wrap gap-2 p-4">
          <input className="input max-w-40" placeholder="名称" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input max-w-64" placeholder="条件，如 site:github.com" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="btn btn-primary" onClick={() => void add()}>
            保存
          </button>
        </div>

        {results.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">还没有智能文件夹。</p>
        ) : (
          <div className="space-y-4">
            {results.map(({ folder, items }) => (
              <div key={folder.id} className="card p-4">
                <div className="mb-2 flex items-center justify-between">
                  <div>
                    <span className="text-sm font-semibold">{folder.name}</span>
                    <span className="ml-2 text-xs text-[var(--muted)]">{folder.query} · {items.length} 条</span>
                  </div>
                  <button
                    className="btn btn-danger"
                    onClick={() => {
                      if (window.confirm(`删除智能文件夹「${folder.name}」？`)) {
                        void setSmartFolders(smartFolders.filter((x) => x.id !== folder.id));
                      }
                    }}
                  >
                    删除
                  </button>
                </div>
                <div className="max-h-48 space-y-1 overflow-auto">
                  {items.slice(0, 30).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">{b.title || b.url}</span>
                      <span className="shrink-0 text-xs text-[var(--muted)]">{b.folderPath}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </ThreeState>
    </div>
  );
}
