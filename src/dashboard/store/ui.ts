import { create } from 'zustand';
import { t } from '../../core/i18n';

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
  | 'safety'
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
  { id: 'transfer', label: '导入导出', group: '工具' },
  { id: 'share', label: '离线分享', group: '工具' },
  { id: 'safety', label: '恢复与撤销', group: '工具' },
  { id: 'ai', label: 'AI 助手', group: 'bottom' },
  { id: 'settings', label: '设置', group: 'bottom' },
  { id: 'guide', label: '使用指南', group: 'bottom' },
];

export function navLabel(id: Route): string {
  const n = NAV.find((x) => x.id === id);
  return n ? t(n.label) : id;
}

export function parseRoute(hash: string): Route {
  const id = hash.replace(/^#\/?/, '');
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
  viewDepth: 1 | 2 | 3;
  rows: OrganizePlanRow[] | null;
  taxonomy: unknown | null;
  depthNote: string | null;
  aiRootAction: 'new' | 'merge';
  pendingDeletes: string[] | null;
}

export interface ToastItem {
  id: number;
  text: string;
  action?: ToastAction;
}

const MAX_TOASTS = 5;

/** 保留最新 5 条，相同文案不重复堆叠（新提示替换旧提示位置）。 */
export function appendToast(list: ToastItem[], item: ToastItem): ToastItem[] {
  return [...list.filter((t) => t.text !== item.text), item].slice(-MAX_TOASTS);
}

export interface ConfirmState {
  text: string;
  onOk: () => void;
  danger: boolean;
}

export interface BookmarkFilter {
  search?: string;
  domain?: string;
  tag?: string;
  status?: string;
}

export interface UiState {
  route: Route;
  bookmarkFilter: BookmarkFilter | null;
  setBookmarkFilter: (f: BookmarkFilter | null) => void;
  toasts: ToastItem[];
  organizeTurns: OrganizeTurn[];
  organizeDraft: OrganizeDraft;
  confirm: ConfirmState | null;
  paletteOpen: boolean;
  setRoute: (r: Route) => void;
  pushToast: (text: string, action?: ToastAction) => void;
  dismissToast: (id: number) => void;
  pushOrganizeTurn: (turn: OrganizeTurn) => number;
  patchOrganizeTurn: (index: number, patch: Partial<OrganizeTurn>) => void;
  appendOrganizeTurn: (index: number, chunk: string) => void;
  clearOrganizeTurns: () => void;
  setOrganizeDraft: (patch: Partial<OrganizeDraft>) => void;
  resetOrganizeDraft: () => void;
  askConfirm: (text: string, onOk: () => void, danger?: boolean) => void;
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
  bookmarkFilter: null,
  setBookmarkFilter: (bookmarkFilter) => set({ bookmarkFilter }),
  toasts: [],
  organizeTurns: [],
  organizeDraft: {
    scopeId: 'all',
    generatedDepth: 2,
    viewDepth: 2,
    rows: null,
    taxonomy: null,
    depthNote: null,
    aiRootAction: 'merge',
    pendingDeletes: null,
  },
  confirm: null,
  paletteOpen: false,
  setRoute: (route) => {
    if (route === get().route) return;
    transition(() => set({ route }));
    if (typeof location !== 'undefined' && location.hash !== toHash(route)) {
      location.hash = toHash(route);
    }
  },
  pushToast: (text, action) => {
    const id = toastSeq++;
    set({ toasts: appendToast(get().toasts, { id, text, action }) });
    setTimeout(() => get().dismissToast(id), action ? 6000 : 3200);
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
        viewDepth: 2,
        rows: null,
        taxonomy: null,
        depthNote: null,
        aiRootAction: 'merge',
        pendingDeletes: null,
      },
      organizeTurns: [],
    }),
  askConfirm: (text, onOk, danger = false) => set({ confirm: { text, onOk, danger } }),
  closeConfirm: () => set({ confirm: null }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));
