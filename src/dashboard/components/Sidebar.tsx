import { useEffect, useMemo, useRef, useState } from 'react';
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
import { Dialog } from './Dialog';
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
  const [earlyOpen, setEarlyOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const versionClicks = useRef<number[]>([]);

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
  const earliest = useMemo(
    () =>
      [...index.bookmarks]
        .sort((a, b) => (a.dateAdded ?? Number.MAX_SAFE_INTEGER) - (b.dateAdded ?? Number.MAX_SAFE_INTEGER))
        .slice(0, 5),
    [index.bookmarks],
  );

  const onVersionClick = () => {
    const now = Date.now();
    const recent = versionClicks.current.filter((t) => now - t < 1200);
    recent.push(now);
    versionClicks.current = recent;
    if (recent.length >= 3) {
      versionClicks.current = [];
      setEarlyOpen(true);
    }
  };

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
      className="sidebar-panel flex h-full w-full shrink-0 flex-col border-r"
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
        <button type="button" className="text-left" onClick={onVersionClick}>
          版本 {APP_VERSION}
        </button>
        <button
          type="button"
          className="inline-flex items-center gap-1 hover:text-[var(--text)]"
          onClick={() => {
            setFeedbackText(`版本 ${APP_VERSION}\n浏览器 ${navigator.userAgent}\n\n问题描述：`);
            setFeedbackOpen(true);
          }}
        >
          <Mail size={12} strokeWidth={1.75} aria-hidden />
          反馈
        </button>
      </div>

      <Dialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} label="反馈与建议">
        <div className="p-6">
          <h2 className="text-base font-bold">反馈与建议</h2>
          <p className="mt-2 text-xs leading-5 text-[var(--text-3)]">
            把下面的内容发到 {FEEDBACK_EMAIL}，也可以一键复制到你的邮箱客户端。
          </p>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-xs text-[var(--text-3)]">反馈内容（可修改）</span>
            <textarea
              className="input min-h-32 w-full resize-y text-xs leading-5"
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
            />
          </label>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn" onClick={() => setFeedbackOpen(false)}>
              关闭
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(feedbackText).then(
                  () => useUiStore.getState().pushToast('已复制反馈内容，粘贴到邮件里发送即可'),
                  () => useUiStore.getState().pushToast('复制失败，请手动选中文本复制'),
                );
              }}
            >
              复制内容
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
                  () => useUiStore.getState().pushToast(`已复制邮箱 ${FEEDBACK_EMAIL}`),
                  () => useUiStore.getState().pushToast(`邮箱：${FEEDBACK_EMAIL}`),
                );
              }}
            >
              复制邮箱
            </button>
            <a
              className="btn btn-primary"
              href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('包子书签整理反馈')}&body=${encodeURIComponent(feedbackText)}`}
              onClick={() => setFeedbackOpen(false)}
            >
              打开邮件客户端
            </a>
          </div>
        </div>
      </Dialog>

      <Dialog open={earlyOpen} onClose={() => setEarlyOpen(false)} label="你最早留下的书签">
        <div className="p-6">
          <h2 className="text-base font-bold">你最早留下的书签</h2>
          {earliest.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--text-3)]">还没有书签</p>
          ) : (
            <div className="mt-4 space-y-1">
              {earliest.map((b) => (
                <a
                  key={b.id}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-[var(--radius-sm)] px-3 py-2 transition-colors hover:bg-[var(--sub)]"
                >
                  <span className="block truncate text-sm font-medium">{b.title || b.url}</span>
                  <span className="block truncate text-xs text-[var(--text-3)]" title={b.url}>
                    {b.url}
                  </span>
                  {b.dateAdded && (
                    <span className="mt-0.5 block text-xs text-[var(--text-3)]">
                      {new Date(b.dateAdded).toLocaleDateString('zh-CN')}
                    </span>
                  )}
                </a>
              ))}
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <button type="button" className="btn" onClick={() => setEarlyOpen(false)}>
              关闭
            </button>
          </div>
        </div>
      </Dialog>
    </aside>
  );
}
