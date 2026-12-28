import { createContext, useContext } from 'react';

export type Theme = 'light' | 'dark';

export interface MotionPref {
  effects: boolean;
  toggleEffects: () => void;
  theme: Theme;
  toggleTheme: () => void;
}

const DEFAULT_MOTION: MotionPref = {
  effects: true,
  toggleEffects: () => undefined,
  theme: 'light',
  toggleTheme: () => undefined,
};

export const MotionContext = createContext<MotionPref>(DEFAULT_MOTION);
export const useMotion = () => useContext(MotionContext);

const THEME_KEY = 'hqd:theme';

/** 读取明暗主题：显式设置优先；未设置时跟随系统 */
export function loadTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'dark' || v === 'light') return v;
  } catch {
    /* ignore */
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#14110d' : '#f4efe3');
}

const KEY = 'hqd:effects';

/** 读取动效开关：显式设置优先；未设置时尊重系统「减少动态效果」 */
export function loadEffects(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === '0') return false;
    if (v === '1') return true;
  } catch {
    /* localStorage 不可用时走默认值 */
  }
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  } catch {
    /* matchMedia 不可用 */
  }
  return true;
}

export function saveEffects(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* 忽略存储失败 */
  }
}
