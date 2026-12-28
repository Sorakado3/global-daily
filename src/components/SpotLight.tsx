import { useEffect } from 'react';

/**
 * 全局追光：给带 `data-spot` 的元素写 `--mx` / `--my`。
 * 桌面端跟随指针（rAF 节流，每帧只读一次 rect）；触屏在点击处触发一次并淡出。
 * 动效关闭 / 系统减少动效 / 非精确指针时不启用。
 */
export default function SpotLight(): null {
  useEffect(() => {
    let fine = false;
    let reduced = false;
    try {
      fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      /* matchMedia 不可用时保持默认（不启用） */
    }
    const fxOff = () => document.documentElement.dataset.fx === 'off';

    let raf = 0;
    let touchTimer = 0;
    let pending: { el: HTMLElement; cx: number; cy: number } | null = null;

    const apply = () => {
      raf = 0;
      const p = pending;
      pending = null;
      if (!p) return;
      const r = p.el.getBoundingClientRect();
      p.el.style.setProperty('--mx', `${Math.round(p.cx - r.left)}px`);
      p.el.style.setProperty('--my', `${Math.round(p.cy - r.top)}px`);
    };

    const closestSpot = (target: EventTarget | null): HTMLElement | null => {
      const t = target as Element | null;
      if (!t || typeof t.closest !== 'function') return null;
      return t.closest('[data-spot]') as HTMLElement | null;
    };

    const onMove = (e: PointerEvent) => {
      if (!fine || reduced || fxOff() || e.pointerType === 'touch') return;
      const el = closestSpot(e.target);
      if (!el) return;
      pending = { el, cx: e.clientX, cy: e.clientY };
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || reduced || fxOff()) return;
      const el = closestSpot(e.target);
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
      el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
      el.classList.add('is-touched');
      window.clearTimeout(touchTimer);
      touchTimer = window.setTimeout(() => el.classList.remove('is-touched'), 700);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(touchTimer);
    };
  }, []);

  return null;
}
