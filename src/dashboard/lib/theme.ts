import { Monitor, Moon, Sun } from 'lucide-react';

export const THEMES = [
  { id: 'system' as const, label: '跟随系统', icon: Monitor },
  { id: 'light' as const, label: '浅色', icon: Sun },
  { id: 'dark' as const, label: '深色', icon: Moon },
];
