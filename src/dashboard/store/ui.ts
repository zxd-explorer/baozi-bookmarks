import { create } from 'zustand';
import { t } from '../../core/i18n';
import { parseHash } from '../../core/hash';
import type { RunSummary } from '../../core/run-summary';

export type Route =
  | 'overview'
  | 'launcher'
  | 'bookmarks'
  | 'organize'
  | 'scan'
  | 'duplicates'
  | 'folders'
  | 'tags'
  | 'url-clean'
  | 'distribution'
  | 'timeline'
  | 'rules'
  | 'smartfolders'
  | 'transfer'
  | 'share'
  | 'ai'
  | 'settings'
  | 'guide';

export const NAV: { id: Route; label: string; group: string }[] = [
  { id: 'overview', label: '总览', group: 'home' },
  { id: 'bookmarks', label: '全部书签', group: '书签' },
  { id: 'launcher', label: '书签导航', group: '书签' },
  { id: 'scan', label: '链接检查', group: '整理' },
  { id: 'folders', label: '文件夹', group: '整理' },
  { id: 'duplicates', label: '重复书签', group: '整理' },
  { id: 'tags', label: '标签', group: '整理' },
  { id: 'url-clean', label: '网址优化', group: '整理' },
  { id: 'organize', label: '智能整理', group: '整理' },
  { id: 'distribution', label: '分布', group: '分析' },
  { id: 'timeline', label: '时间线', group: '分析' },
  { id: 'rules', label: '规则', group: '工具' },
  { id: 'smartfolders', label: '智能文件夹', group: '工具' },
  { id: 'transfer', label: '备份与恢复', group: '工具' },
  { id: 'share', label: '离线分享', group: '工具' },
  { id: 'ai', label: 'AI 助手', group: 'bottom' },
  { id: 'settings', label: '设置', group: 'bottom' },
  { id: 'guide', label: '使用指南', group: 'bottom' },
];

export function navLabel(id: Route): string {
  const n = NAV.find((x) => x.id === id);
  return n ? t(n.label) : id;
}

export function parseRoute(hash: string): Route {
  const raw = parseHash(hash).route;
  const id = raw === 'safety' ? 'transfer' : raw;
  const found = NAV.find((n) => n.id === id);
  return found ? found.id : 'overview';
}

export function toHash(r: Route): string {
  return `#/${r}`;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface OrganizeTurn {
  prompt: string;
  reply?: string;
  error?: string;
  summary?: string;
}

export interface OrganizePlanRow {
  path: string;
  bookmarkIds: string[];
}

export interface OrganizeDraft {
  scopeId: string;
  generatedDepth: 1 | 2 | 3;
  /** 用户指定的一级分类数量上限；null = 自动（系统决定）。 */
  rootCount: number | null;
  viewDepth: 1 | 2 | 3;
  rows: OrganizePlanRow[] | null;
  taxonomy: unknown | null;
  depthNote: string | null;
  aiRootAction: 'new' | 'merge';
  pendingDeletes: string[] | null;
}

export type FocusTarget =
  | { kind: 'scan-group'; group: 'dead' | 'redirected' | 'needs-review'; nonce: number }
  | { kind: 'bookmark'; id: string; nonce: number }
  | { kind: 'folder'; id: string; nonce: number }
  | { kind: 'dup-group'; key: string; nonce: number }
  | { kind: 'tag'; id: string; nonce: number };

export interface ToastItem {
  id: number;
  text: string;
  action?: ToastAction;
  hint?: string;
  duration?: number;
}

/** 有操作按钮的 toast 停留 8 秒，普通 toast 3.2 秒。 */
export function toastDuration(action?: ToastAction): number {
  return action ? 8000 : 3200;
}

const MAX_TOASTS = 5;

/** 保留最新 5 条，相同文案不重复堆叠（新提示替换旧提示位置）。 */
export function appendToast(list: ToastItem[], item: ToastItem): ToastItem[] {
  return [...list.filter((t) => t.text !== item.text), item].slice(-MAX_TOASTS);
}

export interface ConfirmSelect {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export interface ConfirmOpts {
  bullets?: string[];
  sample?: string[];
  select?: ConfirmSelect;
}

export interface ConfirmState {
  text: string;
  onOk: () => void;
  danger: boolean;
  bullets?: string[];
  sample?: string[];
  select?: ConfirmSelect;
}

export interface BookmarkFilter {
  search?: string;
  domain?: string;
  tag?: string;
  status?: string;
}

export type NavProgress = { done: number; total: number } | 'busy';

export interface UiState {
  route: Route;
  navProgress: Partial<Record<Route, NavProgress>>;
  setNavProgress: (route: Route, progress: NavProgress | null) => void;
  bookmarkFilter: BookmarkFilter | null;
  setBookmarkFilter: (f: BookmarkFilter | null) => void;
  toasts: ToastItem[];
  organizeTurns: OrganizeTurn[];
  organizeDraft: OrganizeDraft;
  confirm: ConfirmState | null;
  lastRun: RunSummary | null;
  setLastRun: (run: RunSummary | null) => void;
  focus: FocusTarget | null;
  setFocus: (f: FocusTarget | null) => void;
  paletteOpen: boolean;
  setRoute: (r: Route) => void;
  pushToast: (text: string, action?: ToastAction, hint?: string) => void;
  dismissToast: (id: number) => void;
  pushOrganizeTurn: (turn: OrganizeTurn) => number;
  patchOrganizeTurn: (index: number, patch: Partial<OrganizeTurn>) => void;
  appendOrganizeTurn: (index: number, chunk: string) => void;
  clearOrganizeTurns: () => void;
  setOrganizeDraft: (patch: Partial<OrganizeDraft>) => void;
  resetOrganizeDraft: () => void;
  askConfirm: (text: string, onOk: () => void, danger?: boolean, opts?: ConfirmOpts) => void;
  closeConfirm: () => void;
  setPaletteOpen: (open: boolean) => void;
}

let toastSeq = 1;

function transition(apply: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as Document & { startViewTransition?: (cb: () => void) => void }) : null;
  if (doc?.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    doc.startViewTransition(apply);
  } else {
    apply();
  }
}

export const useUiStore = create<UiState>((set, get) => ({
  route: parseRoute(typeof location !== 'undefined' ? location.hash : ''),
  navProgress: {},
  setNavProgress: (route, progress) => {
    const prev = get().navProgress;
    if (progress === null) {
      if (!(route in prev)) return;
      const next = { ...prev };
      delete next[route];
      set({ navProgress: next });
      return;
    }
    const cur = prev[route];
    if (
      cur === progress ||
      (typeof cur === 'object' &&
        typeof progress === 'object' &&
        cur.done === progress.done &&
        cur.total === progress.total)
    ) {
      return;
    }
    set({ navProgress: { ...prev, [route]: progress } });
  },
  bookmarkFilter: null,
  setBookmarkFilter: (bookmarkFilter) => set({ bookmarkFilter }),
  toasts: [],
  organizeTurns: [],
  organizeDraft: {
    scopeId: 'all',
    generatedDepth: 2,
    rootCount: null,
    viewDepth: 2,
    rows: null,
    taxonomy: null,
    depthNote: null,
    aiRootAction: 'merge',
    pendingDeletes: null,
  },
  confirm: null,
  lastRun: null,
  setLastRun: (lastRun) => set({ lastRun }),
  focus: null,
  setFocus: (focus) => set({ focus }),
  paletteOpen: false,
  setRoute: (route) => {
    if (route === get().route) {
      if (typeof location !== 'undefined' && location.hash !== toHash(route)) {
        location.hash = toHash(route);
      }
      return;
    }
    transition(() => set({ route }));
    if (typeof location !== 'undefined' && location.hash !== toHash(route)) {
      location.hash = toHash(route);
    }
  },
  pushToast: (text, action, hint) => {
    const id = toastSeq++;
    set({ toasts: appendToast(get().toasts, { id, text, action, hint, duration: toastDuration(action) }) });
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  pushOrganizeTurn: (turn) => {
    const index = get().organizeTurns.length;
    set({ organizeTurns: [...get().organizeTurns, turn] });
    return index;
  },
  patchOrganizeTurn: (index, patch) =>
    set({ organizeTurns: get().organizeTurns.map((t, i) => (i === index ? { ...t, ...patch } : t)) }),
  appendOrganizeTurn: (index, chunk) =>
    set({
      organizeTurns: get().organizeTurns.map((t, i) => (i === index ? { ...t, reply: (t.reply ?? '') + chunk } : t)),
    }),
  clearOrganizeTurns: () => set({ organizeTurns: [] }),
  setOrganizeDraft: (patch) => set({ organizeDraft: { ...get().organizeDraft, ...patch } }),
  resetOrganizeDraft: () =>
    set({
      organizeDraft: {
        scopeId: 'all',
        generatedDepth: 2,
        rootCount: null,
        viewDepth: 2,
        rows: null,
        taxonomy: null,
        depthNote: null,
        aiRootAction: 'merge',
        pendingDeletes: null,
      },
      organizeTurns: [],
    }),
  askConfirm: (text, onOk, danger = false, opts) =>
    set({
      confirm: {
        text,
        onOk,
        danger,
        ...(opts?.bullets ? { bullets: opts.bullets } : {}),
        ...(opts?.sample ? { sample: opts.sample } : {}),
        ...(opts?.select ? { select: opts.select } : {}),
      },
    }),
  closeConfirm: () => set({ confirm: null }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));
