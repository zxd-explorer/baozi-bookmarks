import {
  ArrowLeftRight,
  BarChart3,
  Bookmark,
  Clock,
  Copy,
  Filter,
  FolderTree,
  LayoutDashboard,
  Link2Off,
  Settings,
  Tags,
} from 'lucide-react';
import { NAV, useUiStore, type Route } from '../store/ui';
import { BaoziLogo } from './BaoziLogo';

const ICONS: Record<Route, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  scan: Link2Off,
  duplicates: Copy,
  folders: FolderTree,
  tags: Tags,
  distribution: BarChart3,
  timeline: Clock,
  rules: Filter,
  smartfolders: Bookmark,
  transfer: ArrowLeftRight,
  settings: Settings,
};

export function Sidebar() {
  const route = useUiStore((s) => s.route);
  const setRoute = useUiStore((s) => s.setRoute);
  return (
    <aside className="paper-grain flex h-full w-56 shrink-0 flex-col border-r" style={{ borderColor: 'var(--line)', background: 'var(--paper)' }}>
      <div className="flex items-center gap-2 px-4 py-5">
        <BaoziLogo size={38} />
        <div>
          <div className="text-base font-bold leading-tight">包子书签整理</div>
          <div className="text-[11px] text-[var(--muted)]">本地整理 · 不上传</div>
        </div>
      </div>
      <nav className="flex-1 overflow-auto px-2 pb-4">
        {NAV.map((item) => {
          const Icon = ICONS[item.id];
          const active = route === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setRoute(item.id)}
              className="mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors"
              style={{
                background: active ? 'var(--seal-soft)' : 'transparent',
                color: active ? 'var(--seal)' : 'var(--ink-soft)',
                fontWeight: active ? 600 : 400,
                boxShadow: active ? 'inset 3px 0 0 var(--seal)' : 'none',
              }}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </nav>
      <div className="px-4 pb-4 text-[11px] text-[var(--muted)]">v0.3.0 · 本地 git</div>
    </aside>
  );
}
