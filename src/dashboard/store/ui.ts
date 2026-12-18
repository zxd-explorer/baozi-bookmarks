import { create } from 'zustand';

export type Route =
  | 'overview'
  | 'scan'
  | 'duplicates'
  | 'folders'
  | 'tags'
  | 'distribution'
  | 'timeline'
  | 'rules'
  | 'smartfolders'
  | 'transfer'
  | 'settings';

export const NAV: { id: Route; label: string }[] = [
  { id: 'overview', label: '总览' },
  { id: 'scan', label: '失效链接' },
  { id: 'duplicates', label: '重复书签' },
  { id: 'folders', label: '文件夹' },
  { id: 'tags', label: '标签' },
  { id: 'distribution', label: '分布' },
  { id: 'timeline', label: '时间线' },
  { id: 'rules', label: '规则' },
  { id: 'smartfolders', label: '智能文件夹' },
  { id: 'transfer', label: '导入导出' },
  { id: 'settings', label: '设置' },
];

export function parseRoute(hash: string): Route {
  const id = hash.replace(/^#\/?/, '');
  const found = NAV.find((n) => n.id === id);
  return found ? found.id : 'overview';
}

export function toHash(r: Route): string {
  return `#/${r}`;
}

export interface ToastItem {
  id: number;
  text: string;
}

export interface ConfirmState {
  text: string;
  onOk: () => void;
}

export interface UiState {
  route: Route;
  toasts: ToastItem[];
  confirm: ConfirmState | null;
  paletteOpen: boolean;
  setRoute: (r: Route) => void;
  pushToast: (text: string) => void;
  dismissToast: (id: number) => void;
  askConfirm: (text: string, onOk: () => void) => void;
  closeConfirm: () => void;
  setPaletteOpen: (open: boolean) => void;
}

let toastSeq = 1;

export const useUiStore = create<UiState>((set, get) => ({
  route: parseRoute(typeof location !== 'undefined' ? location.hash : ''),
  toasts: [],
  confirm: null,
  paletteOpen: false,
  setRoute: (route) => {
    set({ route });
    if (typeof location !== 'undefined') {
      history.replaceState(null, '', toHash(route));
    }
  },
  pushToast: (text) => {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, text }] });
    setTimeout(() => get().dismissToast(id), 3200);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  askConfirm: (text, onOk) => set({ confirm: { text, onOk } }),
  closeConfirm: () => set({ confirm: null }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));
