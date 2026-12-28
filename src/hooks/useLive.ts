type Live = (live: boolean) => void;

const watchers = new Map<Element, Live>();
let io: IntersectionObserver | null = null;

function ensure(): IntersectionObserver | null {
  if (io) return io;
  if (typeof IntersectionObserver === 'undefined') return null;
  io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const cb = watchers.get(entry.target);
        if (cb) cb(entry.isIntersecting);
      });
    },
    // 上下各留 220px 预载：卡片还没进视口时图腾就开始流动，滚走后立刻停
    { rootMargin: '220px 0px 220px 0px', threshold: 0 },
  );
  return io;
}

/**
 * 元素进出视口时回调。回调里直接改 className，不触发 React 重渲染，
 * 避免 45 张卡片在滚动时反复重渲染。
 */
export function observeLive(el: Element, cb: Live): () => void {
  const obs = ensure();
  if (!obs) return () => undefined;
  watchers.set(el, cb);
  obs.observe(el);
  return () => {
    watchers.delete(el);
    obs.unobserve(el);
  };
}
