import { useEffect } from 'react';
import { spawnRipple } from '../lib/fxRipple';

/**
 * 阅读刻度：手指滑动阅读时，内容每越过一条「阅读线」就轻触一下。
 * - 观察视口 46% 高度处的一条细带，元素进入该带即触发一次（IntersectionObserver，
 *   不逐帧读 rect）；
 * - 触发时给元素挂 `is-tick`（自身轻微节拍），并在阅读线上放一圈透明水波；
 * - 280ms 内只触发一次，元素离开细带后才允许再次触发，避免快速滑动刷屏；
 * - 动效关闭 / 系统减少动效时完全静默。
 */

/** 阅读线位置：视口高度的 46% */
const LINE = 0.46;
const THROTTLE_MS = 280;
const ARM_MS = 700;

export default function ReadTick(): null {
  useEffect(() => {
    const root = document.documentElement;
    let reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      /* matchMedia 不可用时按不减少动效处理 */
    }
    const allowed = () => !reduced && root.dataset.fx !== 'off';

    let io: IntersectionObserver | null = null;
    let mo: MutationObserver | null = null;
    let scanTimer = 0;
    let lastTick = 0;
    let armedAt = performance.now() + ARM_MS;
    const observed = new WeakSet<Element>();
    const inBand = new WeakSet<Element>();

    const fire = (el: HTMLElement) => {
      el.classList.remove('is-tick');
      void el.offsetWidth; /* 重启动画 */
      el.classList.add('is-tick');
      const clipTo = (el.querySelector('.tl-card') as HTMLElement | null) ?? el;
      const r = clipTo.getBoundingClientRect();
      spawnRipple(el, r.left + 14, window.innerHeight * LINE, 'read', {
        clipTo,
        alpha: 0.16,
        neutral: true,
      });
    };

    const onBand: IntersectionObserverCallback = (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (!e.isIntersecting) {
          inBand.delete(el);
          continue;
        }
        if (inBand.has(el)) continue;
        inBand.add(el);
        /* 延后一点再触发：等 reveal 落地，别把水波画在还没显示的卡片上 */
        window.setTimeout(() => {
          if (!el.isConnected) return;
          if (el.classList.contains('tl-row') && !el.classList.contains('is-in')) return;
          if (!allowed()) return;
          const now = performance.now();
          if (now < armedAt || now - lastTick < THROTTLE_MS) return;
          lastTick = now;
          fire(el);
        }, 140);
      }
    };

    const scan = () => {
      if (!io) return;
      document.querySelectorAll('.tl-row, .sheet p').forEach((el) => {
        if (observed.has(el)) return;
        observed.add(el);
        io!.observe(el);
      });
    };

    const scheduleScan = () => {
      if (scanTimer) return;
      scanTimer = window.setTimeout(() => {
        scanTimer = 0;
        scan();
      }, 220);
    };

    try {
      io = new IntersectionObserver(onBand, {
        root: null,
        rootMargin: `-${LINE * 100}% 0px -${(1 - LINE - 0.01) * 100}% 0px`,
        threshold: 0,
      });
    } catch {
      return undefined;
    }

    mo = new MutationObserver((records) => {
      for (const rec of records) {
        const t = rec.target as Element;
        if (t && typeof t.closest === 'function' && t.closest('.fx-touch-layer')) continue;
        scheduleScan();
        return;
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });

    scan();
    window.setTimeout(() => {
      armedAt = 0;
    }, ARM_MS);

    return () => {
      if (io) io.disconnect();
      if (mo) mo.disconnect();
      if (scanTimer) window.clearTimeout(scanTimer);
      document.querySelectorAll('.is-tick').forEach((el) => el.classList.remove('is-tick'));
    };
  }, []);

  return null;
}
