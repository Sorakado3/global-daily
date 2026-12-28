import type { CSSProperties } from 'react';

export type SandKind = 'tab' | 'intro' | 'page';

interface Particle {
  x: number;
  d: number;
  s: number;
  delay: number;
  o: number;
}

/** 固定种子生成少量沙粒，避免每次渲染抖动；只用 transform / opacity 动画 */
const PARTICLES: Particle[] = Array.from({ length: 18 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    x: 4 + r(1) * 92,
    d: 6 + r(2) * 16,
    s: 2 + r(3) * 4,
    delay: r(4) * 140,
    o: 0.35 + r(5) * 0.5,
  };
});

/**
 * 风沙转场：一层宣纸沙色的斜向沙幕 + 少量沙粒，覆盖页面切换的瞬间。
 * pointer-events: none，不拦截任何点击；动效关闭时由 CSS 隐藏。
 */
export default function SandVeil({ kind }: { kind: SandKind }) {
  return (
    <div className={`sand-veil sand-veil-${kind}`} aria-hidden="true">
      <span className="sand-sheet" />
      {PARTICLES.map((p, i) => (
        <i
          key={i}
          style={
            {
              '--sx': `${p.x}%`,
              '--sd': `${p.d}px`,
              '--ss': `${p.s}px`,
              '--sdelay': `${p.delay}ms`,
              '--so': p.o,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
