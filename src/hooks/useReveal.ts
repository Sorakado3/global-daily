import { useEffect, useRef, useState } from 'react';

type Pending = { el: Element; show: () => void };

/**
 * 兜底队列：IntersectionObserver 在快速滚动 / 锚点跳转时会漏报，
 * 这里用一条共享的滚动监听（capture，可收到内层滚动容器）补齐，
 * 凡是顶部已经进入或越过视口的元素一律揭示，保证内容不会被藏没。
 */
const pending = new Set<Pending>();
let rafId = 0;
let bound = false;

function flush() {
  rafId = 0;
  const vh = window.innerHeight || 1;
  pending.forEach((item) => {
    const rect = item.el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return; // 不可见容器里的元素先不处理
    if (rect.top <= vh * 0.94) {
      pending.delete(item);
      item.show();
    }
  });
  if (pending.size === 0) unbind();
}

function schedule() {
  if (!rafId) rafId = window.requestAnimationFrame(flush);
}

function bind() {
  if (bound) return;
  bound = true;
  window.addEventListener('scroll', schedule, { passive: true, capture: true });
  window.addEventListener('resize', schedule, { passive: true });
}

function unbind() {
  if (!bound) return;
  bound = false;
  window.removeEventListener('scroll', schedule, { capture: true });
  window.removeEventListener('resize', schedule);
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

/** 滚动进场：进入视口后添加 is-in，配合 CSS 做渐显上浮 */
export function useReveal<T extends HTMLElement = HTMLDivElement>(delay = 0) {
  const ref = useRef<T | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }

    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setShown(true);
    };

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            show();
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
    );
    io.observe(el);

    const item: Pending = { el, show };
    pending.add(item);
    bind();
    schedule();

    return () => {
      io.disconnect();
      pending.delete(item);
      if (pending.size === 0) unbind();
    };
  }, []);

  return {
    ref,
    cls: shown ? 'is-in' : '',
    style: { transitionDelay: `${delay}ms` } as React.CSSProperties,
  };
}
