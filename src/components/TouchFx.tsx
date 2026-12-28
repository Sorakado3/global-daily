import { useEffect } from 'react';
import { disposeRippleLayer, spawnRipple, type RippleKind } from '../lib/fxRipple';

/**
 * 全局触觉反馈（按钮 / 课程卡 / 导航 / 链接通用）：
 * - 鼠标按下立刻在触点生成水波、墨晕或涟漪环；
 * - 触屏 / 笔按下先只记一笔，等抬手且位移不超过 10px（确认是“轻点”）才放水波——
 *   这样在任意主页上下滑动、惯性翻页都不会再溅出一大片水花；
 * - 给按下的元素挂 `is-pressed`，触屏上也有明确的按压态（iOS 的 :active 不可靠）；
 * - 顺带在文档上挂一个空的 touchstart，让 iOS Safari 的 :active 生效。
 * 动效关闭 / 系统减少动效时不生成波纹，只保留静态按压色。
 */

const PRESS_SELECTOR =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [data-press]';

function kindOf(el: HTMLElement): RippleKind {
  if (el.classList.contains('btn-seal')) return 'seal';
  if (el.classList.contains('dock-item')) return 'dock';
  if (el.classList.contains('continue-card')) return 'hero';
  if (el.classList.contains('more-link')) return 'link';
  if (el.querySelector('.tl-card')) return 'card';
  return 'wave';
}

export default function TouchFx(): null {
  useEffect(() => {
    const root = document.documentElement;
    let reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      /* matchMedia 不可用时按不减少动效处理 */
    }

    let pressed: HTMLElement | null = null;
    let pending: { el: HTMLElement; x: number; y: number; id: number } | null = null;

    const allowed = () => !reduced && root.dataset.fx !== 'off';

    const fire = (el: HTMLElement, x: number, y: number) => {
      if (!allowed()) return;
      spawnRipple(el, x, y, kindOf(el), {
        clipTo: (el.querySelector('.tl-card') as HTMLElement | null) ?? el,
      });
    };

    const release = () => {
      if (pressed) pressed.classList.remove('is-pressed');
      pressed = null;
      pending = null;
    };

    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || typeof t.closest !== 'function') return;
      const el = t.closest(PRESS_SELECTOR) as HTMLElement | null;
      if (!el) return;
      if (pressed && pressed !== el) pressed.classList.remove('is-pressed');
      pressed = el;
      el.classList.add('is-pressed');
      if (e.pointerType === 'mouse') {
        pending = null;
        fire(el, e.clientX, e.clientY);
      } else {
        // 触屏 / 笔：等抬手确认是轻点，滑动则不触发
        pending = { el, x: e.clientX, y: e.clientY, id: e.pointerId };
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!pending || pending.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 10) pending = null;
    };

    const onUp = (e: PointerEvent) => {
      const p = pending;
      if (p && p.id === e.pointerId) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= 10) fire(p.el, e.clientX, e.clientY);
      }
      release();
    };

    const onCancel = (e: PointerEvent) => {
      if (pending && pending.id === e.pointerId) pending = null;
      release();
    };

    const noop = () => {
      /* iOS Safari 需要文档级 touchstart 才会触发 :active */
    };

    window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    window.addEventListener('pointermove', onMove, { capture: true, passive: true });
    window.addEventListener('pointerup', onUp, { capture: true, passive: true });
    window.addEventListener('pointercancel', onCancel, { capture: true, passive: true });
    window.addEventListener('blur', release);
    root.addEventListener('pointerleave', release);
    document.addEventListener('touchstart', noop, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('pointermove', onMove, { capture: true });
      window.removeEventListener('pointerup', onUp, { capture: true });
      window.removeEventListener('pointercancel', onCancel, { capture: true });
      window.removeEventListener('blur', release);
      root.removeEventListener('pointerleave', release);
      document.removeEventListener('touchstart', noop);
      release();
      disposeRippleLayer();
    };
  }, []);

  return null;
}
