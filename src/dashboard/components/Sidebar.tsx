import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bookmark,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Filter,
  FolderTree,
  LayoutDashboard,
  Link2Off,
  ListTree,
  Mail,
  Settings,
  ShieldCheck,
  Sparkles,
  Scissors,
  Tags,
} from 'lucide-react';
import { NAV, useUiStore, type Route } from '../store/ui';
import { useAppStore } from '../store/app';
import { computeTaskCounts } from '../../core/tasks';
import { planUrlCleanup } from '../../core/url-clean';
import { BaoziLogo } from './BaoziLogo';
import { FEEDBACK_EMAIL, APP_VERSION } from '../../config';

const ICONS: Record<Route, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  launcher: Compass,
  bookmarks: ListTree,
  organize: Sparkles,
  scan: Link2Off,
  duplicates: Copy,
  folders: FolderTree,
  tags: Tags,
  'url-clean': Scissors,
  distribution: BarChart3,
  timeline: Clock,
  rules: Filter,
  smartfolders: Bookmark,
  transfer: ArrowLeftRight,
  safety: ShieldCheck,
  ai: Bot,
  settings: Settings,
  guide: BookOpen,
};

const GROUPS: { key: string; label: string }[] = [
  { key: '书签', label: '书签' },
  { key: '整理', label: '整理' },
  { key: '分析', label: '分析' },
  { key: '工具', label: '工具' },
];

const COLLAPSIBLE = new Set(['分析', '工具']);

type Badge = { count: number; tone: 'accent' | 'danger' | 'muted' } | null;

function NavButton({ id, label, badge }: { id: Route; label: string; badge?: Badge }) {
  const route = useUiStore((s) => s.route);
  const setRoute = useUiStore((s) => s.setRoute);
  const Icon = ICONS[id];
  const active = route === id;
  return (
    <button
      type="button"
      className="nav-item"
      aria-current={active ? 'page' : undefined}
      onClick={() => setRoute(id)}
    >
      <Icon size={17} strokeWidth={1.75} aria-hidden />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && badge.count > 0 && (
        <span className={`nav-badge ${badge.tone === 'danger' ? 'nav-badge-danger' : badge.tone === 'muted' ? 'nav-badge-muted' : ''}`}>
          {badge.count > 999 ? '999+' : badge.count}
        </span>
      )}
    </button>
  );
}

export function Sidebar() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const route = useUiStore((s) => s.route);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set<string>());

  useEffect(() => {
    const group = NAV.find((n) => n.id === route)?.group;
    if (!group || !COLLAPSIBLE.has(group)) return;
    setCollapsed((prev) => {
      if (!prev.has(group)) return prev;
      const next = new Set(prev);
      next.delete(group);
      return next;
    });
  }, [route]);

  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const bottom = NAV.filter((n) => n.group === 'bottom');
  const home = NAV.find((n) => n.id === 'overview')!;
  const counts = useMemo(() => computeTaskCounts(index, meta), [index, meta]);
  const urlCleanCount = useMemo(() => planUrlCleanup(index).length, [index]);

  const badges: Partial<Record<Route, Badge>> = {
    scan: counts.broken > 0 ? { count: counts.broken, tone: 'danger' } : null,
    duplicates: counts.duplicates > 0 ? { count: counts.duplicates, tone: 'muted' } : null,
    folders: counts.emptyFolders + counts.singleFolders > 0 ? { count: counts.emptyFolders + counts.singleFolders, tone: 'muted' } : null,
    tags: counts.unclassified > 0 ? { count: counts.unclassified, tone: 'muted' } : null,
    'url-clean': urlCleanCount > 0 ? { count: urlCleanCount, tone: 'muted' } : null,
    bookmarks: { count: index.bookmarks.length, tone: 'muted' },
  };

  return (
    <aside
      className="flex h-full w-56 shrink-0 flex-col border-r"
      style={{ borderColor: 'var(--border)', background: 'var(--sidebar)' }}
    >
      <div className="flex items-center gap-3 px-4 py-4">
        <BaoziLogo size={40} />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold leading-tight">包子书签整理</div>
          <div className="text-xs text-[var(--text-3)]">书签只在本机，不上传</div>
        </div>
      </div>
      <nav className="flex-1 overflow-auto px-2 pb-4" aria-label="主导航">
        <NavButton id={home.id} label={home.label} />
        {GROUPS.map((g) => {
          const foldable = COLLAPSIBLE.has(g.key);
          const closed = foldable && collapsed.has(g.key);
          return (
            <div key={g.key}>
              {foldable ? (
                <button
                  type="button"
                  className="nav-group-toggle"
                  aria-expanded={!closed}
                  onClick={() => toggleGroup(g.key)}
                >
                  {closed ? <ChevronRight size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
                  {g.label}
                </button>
              ) : (
                <div className="nav-group-label">{g.label}</div>
              )}
              {!closed &&
                NAV.filter((n) => n.group === g.key).map((n) => (
                  <NavButton key={n.id} id={n.id} label={n.label} badge={badges[n.id]} />
                ))}
            </div>
          );
        })}
      </nav>
      <div className="px-2 pb-2" style={{ borderTop: '1px solid var(--border)' }}>
        {bottom.map((n) => (
          <NavButton key={n.id} id={n.id} label={n.label} />
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pb-3 text-xs text-[var(--text-3)]">
        <span>版本 {APP_VERSION}</span>
        <a
          href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('包子书签整理反馈')}&body=${encodeURIComponent(`版本 ${APP_VERSION}\n浏览器 ${navigator.userAgent}\n\n问题描述：`)}`}
          className="inline-flex items-center gap-1 hover:text-[var(--text)]"
        >
          <Mail size={12} strokeWidth={1.75} aria-hidden />
          反馈
        </a>
      </div>
    </aside>
  );
}
