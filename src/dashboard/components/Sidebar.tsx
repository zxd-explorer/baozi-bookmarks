import { getLang, localeTag, t, tn } from '../../core/i18n';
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
  Sparkles,
  Scissors,
  Share2,
  Tags,
} from 'lucide-react';
import { NAV, navLabel, useUiStore, type NavProgress, type Route } from '../store/ui';
import { useAppStore } from '../store/app';
import { useScanStore } from '../store/scan';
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
  share: Share2,
  ai: Bot,
  settings: Settings,
  guide: BookOpen,
};

const GROUPS = ['书签', '整理', '分析', '工具'] as const;

const COLLAPSIBLE = new Set(['分析', '工具']);

function groupLabel(key: string): string {
  if (key === '书签') return t('书签');
  if (key === '整理') return t('整理');
  if (key === '分析') return t('分析');
  return t('工具');
}

type Badge = { count: number; tone: 'accent' | 'danger' | 'muted'; title: string } | null;

function NavButton({ id, label, badge, progress }: { id: Route; label: string; badge?: Badge; progress?: NavProgress }) {
  const route = useUiStore((s) => s.route);
  const setRoute = useUiStore((s) => s.setRoute);
  const Icon = ICONS[id];
  const active = route === id;
  const percent =
    progress && progress !== 'busy' ? (progress.total > 0 ? Math.round(Math.max(0, Math.min(1, progress.done / progress.total)) * 100) : 0) : null;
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
        <span
          className={`nav-badge ${badge.tone === 'danger' ? 'nav-badge-danger' : badge.tone === 'muted' ? 'nav-badge-muted' : ''}`}
          title={badge.title}
          aria-label={badge.title}
        >
          {badge.count > 999 ? '999+' : badge.count}
        </span>
      )}
      {progress && (
        <>
          <span
            className={`nav-progress${progress === 'busy' ? ' nav-progress-busy' : ''}`}
            aria-hidden="true"
          >
            <span className="nav-progress-bar" style={percent === null ? undefined : { width: `${percent}%` }} />
          </span>
          <span className="sr-only">
            {progress === 'busy' ? t('进行中') : t('{v0} / {v1}', { v0: progress.done, v1: progress.total })}
          </span>
        </>
      )}
    </button>
  );
}

export function Sidebar() {
  const index = useAppStore((s) => s.index);
  const meta = useAppStore((s) => s.meta);
  const route = useUiStore((s) => s.route);
  const navProgress = useUiStore((s) => s.navProgress);
  const scanStatus = useScanStore((s) => s.status);
  const scanDone = useScanStore((s) => s.done);
  const scanTotal = useScanStore((s) => s.total);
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
  const counts = useMemo(() => computeTaskCounts(index, meta), [index, meta, getLang()]);
  const urlCleanCount = useMemo(() => planUrlCleanup(index, meta).length, [index, meta]);
  const earliest = useMemo(
    () =>
      earlyOpen
        ? [...index.bookmarks]
            .sort((a, b) => (a.dateAdded ?? Number.MAX_SAFE_INTEGER) - (b.dateAdded ?? Number.MAX_SAFE_INTEGER))
            .slice(0, 5)
        : [],
    [index.bookmarks, earlyOpen],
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

  const folderPending = counts.emptyFolders + counts.singleFolders;
  const badges: Partial<Record<Route, Badge>> = {
    scan: counts.broken > 0 ? { count: counts.broken, tone: 'danger', title: tn(counts.broken, '{v0} 条失效链接') } : null,
    duplicates:
      counts.duplicates > 0 ? { count: counts.duplicates, tone: 'muted', title: tn(counts.duplicates, '{v0} 条重复书签') } : null,
    folders: folderPending > 0 ? { count: folderPending, tone: 'muted', title: tn(folderPending, '{v0} 个待整理文件夹') } : null,
    tags: counts.unclassified > 0 ? { count: counts.unclassified, tone: 'muted', title: tn(counts.unclassified, '{v0} 条未归类书签') } : null,
    'url-clean': urlCleanCount > 0 ? { count: urlCleanCount, tone: 'muted', title: tn(urlCleanCount, '{v0} 条可优化网址') } : null,
    bookmarks: { count: index.bookmarks.length, tone: 'muted', title: tn(index.bookmarks.length, '共 {v0} 条书签') },
  };
  const tasks: Partial<Record<Route, NavProgress>> = { ...navProgress };
  if (scanStatus === 'running' && scanTotal > 0) tasks.scan = { done: scanDone, total: scanTotal };

  return (
    <aside
      className="sidebar-panel flex h-full w-full shrink-0 flex-col border-r"
      style={{ borderColor: 'var(--border)', background: 'var(--sidebar)' }}
    >
      <div className="flex items-center gap-3 px-4 py-4">
        <BaoziLogo size={40} />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-bold leading-tight">{t('包子书签整理')}</div>
          <div className="text-xs text-[var(--text-3)]">{t('书签只在本机，不上传')}</div>
        </div>
      </div>
      <nav className="flex-1 overflow-auto px-2 pb-4" aria-label={t('主导航')}>
        <NavButton id={home.id} label={navLabel(home.id)} />
        {GROUPS.map((group) => {
          const foldable = COLLAPSIBLE.has(group);
          const closed = foldable && collapsed.has(group);
          return (
            <div key={group}>
              {foldable ? (
                <button
                  type="button"
                  className="nav-group-toggle"
                  aria-expanded={!closed}
                  onClick={() => toggleGroup(group)}
                >
                  {closed ? <ChevronRight size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
                  {groupLabel(group)}
                </button>
              ) : (
                <div className="nav-group-label">{groupLabel(group)}</div>
              )}
              {!closed &&
                NAV.filter((n) => n.group === group).map((n) => (
                  <NavButton key={n.id} id={n.id} label={navLabel(n.id)} badge={badges[n.id]} progress={tasks[n.id]} />
                ))}
            </div>
          );
        })}
      </nav>
      <div className="px-2 pb-2" style={{ borderTop: '1px solid var(--border)' }}>
        {bottom.map((n) => (
          <NavButton key={n.id} id={n.id} label={navLabel(n.id)} progress={tasks[n.id]} />
        ))}
      </div>
      <div className="flex items-center justify-between px-4 pb-3 text-xs text-[var(--text-3)]">
        <button type="button" className="sidebar-footer-btn text-left" onClick={onVersionClick}>
          {t('版本 {v0}', { v0: APP_VERSION })}
        </button>
        <button
          type="button"
          className="sidebar-footer-btn inline-flex items-center gap-1 hover:text-[var(--text)]"
          onClick={() => {
            setFeedbackText(t('版本 {v0} 浏览器 {v1} 问题描述：', { v0: APP_VERSION, v1: navigator.userAgent }));
            setFeedbackOpen(true);
          }}
        >
          <Mail size={12} strokeWidth={1.75} aria-hidden />
          {t('反馈')}</button>
      </div>

      <Dialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} label={t('反馈与建议')}>
        <div className="p-6">
          <h2 className="text-base font-bold">{t('反馈与建议')}</h2>
          <p className="mt-2 text-xs leading-5 text-[var(--text-3)]">
            {t('把下面的内容发到 {v0}，也可以一键复制到你的邮箱客户端。', { v0: FEEDBACK_EMAIL })}</p>
          <label className="mt-4 block">
            <span className="mb-1.5 block text-xs text-[var(--text-3)]">{t('反馈内容（可修改）')}</span>
            <textarea
              className="input min-h-32 w-full resize-y text-xs leading-5"
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
            />
          </label>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn" onClick={() => setFeedbackOpen(false)}>
              {t('关闭')}</button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(feedbackText).then(
                  () => useUiStore.getState().pushToast(t('已复制反馈内容，粘贴到邮件里发送即可')),
                  () => useUiStore.getState().pushToast(t('复制失败，请手动选中文本复制')),
                );
              }}
            >
              {t('复制内容')}</button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                void navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(
                  () => useUiStore.getState().pushToast(t('已复制邮箱 {v0}', { v0: FEEDBACK_EMAIL })),
                  () => useUiStore.getState().pushToast(t('邮箱：{v0}', { v0: FEEDBACK_EMAIL })),
                );
              }}
            >
              {t('复制邮箱')}</button>
            <a
              className="btn btn-primary"
              href={t('mailto:{v0}?subject={v1}&body={v2}', { v0: FEEDBACK_EMAIL, v1: encodeURIComponent('包子书签整理反馈'), v2: encodeURIComponent(feedbackText) })}
              onClick={() => setFeedbackOpen(false)}
            >
              {t('打开邮件客户端')}</a>
          </div>
        </div>
      </Dialog>

      <Dialog open={earlyOpen} onClose={() => setEarlyOpen(false)} label={t('你最早留下的书签')}>
        <div className="p-6">
          <h2 className="text-base font-bold">{t('你最早留下的书签')}</h2>
          {earliest.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--text-3)]">{t('还没有书签')}</p>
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
                      {new Date(b.dateAdded).toLocaleDateString(localeTag())}
                    </span>
                  )}
                </a>
              ))}
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <button type="button" className="btn" onClick={() => setEarlyOpen(false)}>
              {t('关闭')}</button>
          </div>
        </div>
      </Dialog>
    </aside>
  );
}
