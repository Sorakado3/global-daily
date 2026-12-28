import { createContext, useContext } from 'react';

export interface MotionPref {
  effects: boolean;
  toggleEffects: () => void;
}

const DEFAULT_MOTION: MotionPref = { effects: true, toggleEffects: () => undefined };

export const MotionContext = createContext<MotionPref>(DEFAULT_MOTION);
export const useMotion = () => useContext(MotionContext);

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
