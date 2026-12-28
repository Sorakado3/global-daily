import { useEffect } from 'react';

/**
 * 全局滚动联动（rAF 节流）：
 * - 给 `<html>` 写 `--scroll-y`，供视差 / scroll-linked 使用；
 * - 给 `<html>` 打 `data-stuck="1"`，供吸顶元素切换紧凑态。
 * 动效关闭或系统减少动效时不写 `--scroll-y`（吸顶态仍然更新，它是静态样式）。
 */
export default function ScrollFx(): null {
  useEffect(() => {
    let raf = 0;
    let reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      /* ignore */
    }

    const apply = () => {
      raf = 0;
      const y = Math.max(0, window.scrollY || window.pageYOffset || 0);
      const root = document.documentElement;
      root.dataset.stuck = y > 120 ? '1' : '0';
      // 阅读进度：始终更新（它是静态指示，不属于装饰动效）
      const max = Math.max(1, root.scrollHeight - window.innerHeight);
      root.style.setProperty('--scroll-progress', Math.min(1, y / max).toFixed(4));
      if (!reduced && root.dataset.fx !== 'off') {
        root.style.setProperty('--scroll-y', String(Math.round(y)));
      }
    };

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };

    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return null;
}
