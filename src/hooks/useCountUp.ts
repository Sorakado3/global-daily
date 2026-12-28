import { useEffect, useRef, useState } from 'react';
import { useMotion } from '../lib/motion';

function prefersReduced(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * 数字滚动：返回当前应显示的整数。
 * 动效关闭或系统「减少动态效果」时直接返回终值，不做动画。
 *
 * @param value    目标值
 * @param duration 动画时长（ms）
 * @param from     首次动画的起始值；不传则首次不做动画，只在数值变化时滚动
 */
export function useCountUp(value: number, duration = 600, from?: number): number {
  const { effects } = useMotion();
  const enabled = effects && !prefersReduced();
  const shownRef = useRef<number>(from ?? value);
  const [shown, setShown] = useState<number>(from ?? value);

  useEffect(() => {
    if (!enabled) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const start = shownRef.current;
    if (start === value) {
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / duration));
      const cur = Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      shownRef.current = cur;
      setShown(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, enabled]);

  return shown;
}
