import { useEffect } from 'react';
import { disposeRippleLayer, spawnRipple, type RippleKind } from '../lib/fxRipple';

/**
 * 全局触觉反馈（按钮 / 课程卡 / 导航 / 链接通用）：
 * - 按下时在触点生成水波、墨晕或涟漪环，具体性格按元素类型自动挑选；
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

    const allowed = () => !reduced && root.dataset.fx !== 'off';

    const release = () => {
      if (pressed) pressed.classList.remove('is-pressed');
      pressed = null;
    };

    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || typeof t.closest !== 'function') return;
      const el = t.closest(PRESS_SELECTOR) as HTMLElement | null;
      if (!el) return;
      if (pressed && pressed !== el) pressed.classList.remove('is-pressed');
      pressed = el;
      el.classList.add('is-pressed');
      if (!allowed()) return;
      spawnRipple(el, e.clientX, e.clientY, kindOf(el), {
        clipTo: (el.querySelector('.tl-card') as HTMLElement | null) ?? el,
      });
    };

    const noop = () => {
      /* iOS Safari 需要文档级 touchstart 才会触发 :active */
    };

    window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    window.addEventListener('pointerup', release, { capture: true, passive: true });
    window.addEventListener('pointercancel', release, { capture: true, passive: true });
    window.addEventListener('blur', release);
    root.addEventListener('pointerleave', release);
    document.addEventListener('touchstart', noop, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', onDown, { capture: true });
      window.removeEventListener('pointerup', release, { capture: true });
      window.removeEventListener('pointercancel', release, { capture: true });
      window.removeEventListener('blur', release);
      root.removeEventListener('pointerleave', release);
      document.removeEventListener('touchstart', noop);
      release();
      disposeRippleLayer();
    };
  }, []);

  return null;
}
