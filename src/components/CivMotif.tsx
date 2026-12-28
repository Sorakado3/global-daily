import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { FxKey } from '../lib/civFx';

export interface CivMotifProps {
  fx: FxKey;
  className?: string;
}

const S = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/* ─────────────────────────── 中国 · 水墨 ─────────────────────────── */
function China(): ReactNode {
  return (
    <g {...S}>
      {/* 远山 */}
      <path d="M16 84 C 27 58 39 62 48 78 C 55 56 70 54 81 76 C 87 66 94 63 102 84" strokeWidth={1.6} />
      <path d="M24 92 C 33 76 43 78 50 90" strokeWidth={1.2} opacity={0.65} />
      {/* 竹 */}
      <path d="M30 6 C 28 18 28 30 30 44" strokeWidth={1.2} opacity={0.6} />
      <path d="M30 14 C 38 12 46 14 50 20 C 42 24 34 22 30 14 Z" strokeWidth={1.4} />
      <path d="M29 26 C 37 24 45 26 49 32 C 41 36 33 33 29 26 Z" strokeWidth={1.2} />
      <path d="M30 38 C 22 38 16 42 13 48 C 21 50 28 46 30 38 Z" strokeWidth={1.2} />
      {/* 印章 */}
      <rect x="80" y="88" width="22" height="22" rx="2" strokeWidth={1.5} />
      <path d="M86 95 H96 M91 95 V104 M86 100 H96" strokeWidth={1.1} />
    </g>
  );
}

/* ─────────────────────────── 日本 · 浮世绘 ─────────────────────────── */
function Japan(): ReactNode {
  return (
    <g {...S}>
      {/* 富士山 */}
      <path d="M44 70 L62 30 L80 70" strokeWidth={1.6} />
      <path d="M54 47 L62 30 L70 47" strokeWidth={1.2} opacity={0.8} />
      <path d="M40 74 H84" strokeWidth={1.3} />
      {/* 海浪（青海波） */}
      <path d="M18 98 a13 13 0 0 1 26 0" strokeWidth={1.3} />
      <path d="M36 98 a13 13 0 0 1 26 0" strokeWidth={1.3} />
      <path d="M54 98 a13 13 0 0 1 26 0" strokeWidth={1.3} />
      <path d="M72 98 a13 13 0 0 1 26 0" strokeWidth={1.3} />
      {/* 大浪卷 */}
      <path d="M14 56 C 24 40 42 40 44 54 C 46 64 34 68 30 60 C 27 54 34 50 38 54" strokeWidth={1.5} />
      <path d="M48 44 l4 -6 M56 40 l3 -7 M62 42 l6 -5" strokeWidth={1.1} opacity={0.7} />
    </g>
  );
}

/* ─────────────────────────── 两河 · 泥板 ─────────────────────────── */
function Mesopotamia(): ReactNode {
  return (
    <g {...S}>
      <rect x="28" y="22" width="64" height="76" rx="9" strokeWidth={1.6} />
      <path d="M28 42 H92 M28 62 H92 M28 82 H92" strokeWidth={1.1} opacity={0.55} />
      {/* 楔形刻痕 */}
      <path d="M36 28 l5 4 l-5 4 M48 28 l5 4 l-5 4 M60 28 l5 4 l-5 4 M72 28 l5 4 l-5 4 M80 28 l5 4 l-5 4" strokeWidth={1.3} />
      <path d="M36 47 h8 M41 44 v8 M52 47 h8 M57 44 v8 M68 47 h8 M73 44 v8 M82 47 h5" strokeWidth={1.3} />
      <path d="M36 74 l5 -5 l5 5 M52 74 l5 -5 l5 5 M68 74 l5 -5 l5 5 M82 74 l3 -3 l3 3" strokeWidth={1.3} />
      <path d="M40 88 v6 M48 88 v6 M56 88 v6 M64 88 v6 M72 88 v6 M80 88 v6" strokeWidth={1.2} opacity={0.85} />
    </g>
  );
}

/* ─────────────────────────── 古埃及 · 莎草 ─────────────────────────── */
function Egypt(): ReactNode {
  return (
    <g {...S}>
      {/* 主金字塔 */}
      <path d="M34 78 L60 30 L86 78 Z" strokeWidth={1.6} />
      <path d="M60 30 L60 78" strokeWidth={1.1} opacity={0.45} />
      {/* 副金字塔 */}
      <path d="M14 78 L26 58 L38 78" strokeWidth={1.2} opacity={0.75} />
      {/* 象形符号（安卡） */}
      <path d="M96 24 V34 M91 28 H101 M93 34 q3 4 6 0" strokeWidth={1.2} />
      {/* 尼罗河水波 */}
      <path d="M14 86 H106" strokeWidth={1.2} opacity={0.5} />
      <path d="M18 94 q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0" strokeWidth={1.3} />
    </g>
  );
}

/* ─────────────────────────── 波斯 · 星盘 ─────────────────────────── */
function Islam(): ReactNode {
  return (
    <g {...S}>
      {/* 八角星几何 */}
      <rect x="38" y="36" width="44" height="44" strokeWidth={1.5} />
      <path d="M60 28 L92 60 L60 92 L28 60 Z" strokeWidth={1.5} />
      <circle cx="60" cy="60" r="11" strokeWidth={1.2} opacity={0.7} />
      {/* 新月 */}
      <path d="M22 22 a13 13 0 1 0 13 17 a10 10 0 1 1 -13 -17 Z" strokeWidth={1.4} />
    </g>
  );
}

/* ─────────────────────────── 印度 · 贝叶 ─────────────────────────── */
function India(): ReactNode {
  const petals = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <g {...S}>
      <circle cx="60" cy="60" r="37" strokeWidth={1.3} opacity={0.55} />
      {petals.map((a) => (
        <path
          key={a}
          d="M60 25 C 69 37 69 47 60 53 C 51 47 51 37 60 25 Z"
          strokeWidth={1.3}
          transform={`rotate(${a} 60 60)`}
        />
      ))}
      <circle cx="60" cy="60" r="7" strokeWidth={1.5} />
      <circle cx="60" cy="60" r="2.2" strokeWidth={1.4} />
    </g>
  );
}

/* ─────────────────────────── 希腊 · 陶瓶 ─────────────────────────── */
function Greece(): ReactNode {
  return (
    <g {...S}>
      {/* 回纹带 */}
      <path d="M16 42 H104" strokeWidth={1.4} />
      <path d="M22 42 V26 H40 V36 H30 V31 H34 M46 42 V26 H64 V36 H54 V31 H58 M70 42 V26 H88 V36 H78 V31 H82 M94 42 V26 H104 V36 H100" strokeWidth={1.2} />
      {/* 陶瓶 */}
      <path d="M48 54 C 38 66 38 86 50 94 L70 94 C 82 86 82 66 72 54 Z" strokeWidth={1.5} />
      <path d="M52 54 V50 H68 V54" strokeWidth={1.4} />
      <path d="M48 60 C 38 58 38 48 47 47 M72 60 C 82 58 82 48 73 47" strokeWidth={1.3} />
      <path d="M46 94 H74" strokeWidth={1.4} />
      <path d="M42 74 H78" strokeWidth={1.1} opacity={0.55} />
    </g>
  );
}

/* ─────────────────────────── 罗马 · 碑铭 ─────────────────────────── */
function Rome(): ReactNode {
  return (
    <g {...S}>
      {/* 拱券 */}
      <path d="M38 96 V62 A22 22 0 0 1 82 62 V96" strokeWidth={1.6} />
      <path d="M48 96 V62 A12 12 0 0 1 72 62 V96" strokeWidth={1.2} opacity={0.75} />
      {/* 柱头与柱基 */}
      <path d="M33 62 H43 M33 66 H43 M77 62 H87 M77 66 H87" strokeWidth={1.3} />
      <path d="M33 96 H43 M77 96 H87 M30 100 H90" strokeWidth={1.3} />
      {/* 桂枝 */}
      <path d="M96 26 C 86 42 86 62 96 78" strokeWidth={1.3} />
      <path d="M92 34 q-7 0 -7 -5 q7 0 7 5 M92 48 q-7 0 -7 -5 q7 0 7 5 M92 62 q-7 0 -7 -5 q7 0 7 5 M93 76 q-7 0 -7 -5 q7 0 7 5" strokeWidth={1.1} opacity={0.85} />
    </g>
  );
}

/* ─────────────────────────── 中世纪 · 花窗 ─────────────────────────── */
function Medieval(): ReactNode {
  return (
    <g {...S}>
      {/* 尖拱 */}
      <path d="M32 98 V62 L60 22 L88 62 V98" strokeWidth={1.6} />
      <path d="M42 98 V66 L60 42 L78 66 V98" strokeWidth={1.2} opacity={0.8} />
      {/* 玫瑰窗 */}
      <circle cx="60" cy="54" r="11" strokeWidth={1.4} />
      <circle cx="60" cy="47" r="2.6" strokeWidth={1.1} />
      <circle cx="66" cy="51" r="2.6" strokeWidth={1.1} />
      <circle cx="66" cy="59" r="2.6" strokeWidth={1.1} />
      <circle cx="60" cy="63" r="2.6" strokeWidth={1.1} />
      <circle cx="54" cy="59" r="2.6" strokeWidth={1.1} />
      <circle cx="54" cy="51" r="2.6" strokeWidth={1.1} />
      {/* 竖棂 */}
      <path d="M56 96 V76 M64 96 V76" strokeWidth={1.1} opacity={0.6} />
    </g>
  );
}

/* ─────────────────────────── 草原 · 风沙 ─────────────────────────── */
function Steppe(): ReactNode {
  return (
    <g {...S}>
      {/* 卷草云纹 */}
      <path d="M16 44 C 26 26 42 28 44 44 C 46 56 32 60 28 50 C 25 43 34 39 38 45" strokeWidth={1.5} />
      <path d="M60 44 C 70 26 86 28 88 44 C 90 56 76 60 72 50 C 69 43 78 39 82 45" strokeWidth={1.5} />
      <path d="M16 44 C 24 38 30 34 38 32 M60 44 C 68 38 74 34 82 32" strokeWidth={1.1} opacity={0.6} />
      {/* 风沙点 */}
      <path d="M20 70 h10 M42 76 h8 M62 68 h12 M84 78 h9 M30 88 h7 M56 88 h9 M76 90 h6" strokeWidth={1.2} opacity={0.8} />
      <circle cx="94" cy="62" r="1.4" strokeWidth={1.1} opacity={0.8} />
      <circle cx="52" cy="62" r="1.4" strokeWidth={1.1} opacity={0.8} />
    </g>
  );
}

/* ─────────────────────────── 近代欧洲 · 铜版 ─────────────────────────── */
function Engraving(): ReactNode {
  return (
    <g {...S}>
      {/* 齿轮 */}
      <circle cx="44" cy="42" r="17" strokeWidth={1.5} />
      <circle cx="44" cy="42" r="6" strokeWidth={1.3} />
      <path d="M44 21 V27 M44 57 V63 M23 42 H29 M59 42 H65 M29 27 L33 31 M55 53 L59 57 M59 27 L55 31 M33 53 L29 57" strokeWidth={1.4} />
      {/* 排线 */}
      <path d="M64 58 H100 M64 66 H100 M64 74 H100 M64 82 H100 M64 90 H100" strokeWidth={1} opacity={0.55} />
      <path d="M70 58 V90 M78 58 V90 M86 58 V90 M94 58 V90" strokeWidth={1} opacity={0.45} />
      {/* 活字格 */}
      <path d="M14 62 H30 V78 H14 Z M34 62 H50 V78 H34 Z" strokeWidth={1.3} />
      <path d="M17 68 H27 M37 68 H47" strokeWidth={1.1} opacity={0.7} />
      <path d="M14 88 H50" strokeWidth={1.3} />
    </g>
  );
}

/* ─────────────────────────── 美洲 · 石雕 ─────────────────────────── */
function Maya(): ReactNode {
  return (
    <g {...S}>
      {/* 阶梯金字塔 */}
      <path d="M24 96 H96 M30 96 V86 H44 V74 H56 V62 H68 V50 H80 V96" strokeWidth={1.5} />
      <path d="M44 86 H90 M56 74 H86 M68 62 H84" strokeWidth={1.1} opacity={0.5} />
      {/* 太阳石齿 */}
      <circle cx="60" cy="26" r="12" strokeWidth={1.5} />
      <path d="M60 8 V14 M60 38 V44 M42 26 H48 M72 26 H78 M47 13 L51 17 M69 35 L73 39 M73 13 L69 17 M51 35 L47 39" strokeWidth={1.3} />
      <circle cx="60" cy="26" r="4" strokeWidth={1.2} />
    </g>
  );
}

/* ─────────────────────────── 安第斯 · 织纹 ─────────────────────────── */
function Andean(): ReactNode {
  return (
    <g {...S}>
      {/* 山峰 */}
      <path d="M18 52 L36 22 L54 52" strokeWidth={1.6} />
      <path d="M58 52 L76 20 L94 52" strokeWidth={1.6} />
      <path d="M28 52 H46 M66 52 H88" strokeWidth={1.1} opacity={0.55} />
      {/* 织纹带 */}
      <path d="M14 66 L24 56 L34 66 L44 56 L54 66 L64 56 L74 66 L84 56 L94 66 L104 56" strokeWidth={1.4} />
      <path d="M14 78 L24 88 L34 78 L44 88 L54 78 L64 88 L74 78 L84 88 L94 78 L104 88" strokeWidth={1.4} />
      <path d="M14 72 H106" strokeWidth={1.1} opacity={0.5} />
      {/* 菱格 */}
      <path d="M30 96 L38 102 L46 96 L38 90 Z" strokeWidth={1.2} opacity={0.85} />
    </g>
  );
}

/* ─────────────────────────── 非洲 · 岩画 ─────────────────────────── */
function Africa(): ReactNode {
  return (
    <g {...S}>
      {/* 岩画太阳 */}
      <circle cx="34" cy="28" r="9" strokeWidth={1.4} />
      <path d="M34 13 V18 M34 38 V43 M19 28 H24 M44 28 H49 M23 17 L27 21 M41 35 L45 39 M45 17 L41 21 M27 35 L23 39" strokeWidth={1.2} />
      {/* 岩画动物 */}
      <path d="M20 70 C 20 62 30 57 42 58 C 54 59 60 63 63 68" strokeWidth={1.5} />
      <path d="M20 70 C 26 78 44 80 58 73" strokeWidth={1.3} />
      <path d="M63 68 L72 61 L68 53" strokeWidth={1.4} />
      <path d="M68 53 L64 45 M69 53 L75 47" strokeWidth={1.2} />
      <path d="M27 77 L25 92 M40 79 L39 93 M52 77 L53 92 M60 71 L62 88" strokeWidth={1.4} />
      <path d="M20 70 L12 58" strokeWidth={1.2} />
      {/* 点纹 */}
      <circle cx="86" cy="70" r="1.3" strokeWidth={1.1} opacity={0.85} />
      <circle cx="94" cy="82" r="1.3" strokeWidth={1.1} opacity={0.85} />
      <circle cx="84" cy="92" r="1.3" strokeWidth={1.1} opacity={0.85} />
      <circle cx="94" cy="58" r="1.3" strokeWidth={1.1} opacity={0.85} />
    </g>
  );
}

/* ─────────────────────────── 现代 · 铅印 ─────────────────────────── */
function Modern(): ReactNode {
  const dots: ReactNode[] = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 6; c += 1) {
      const rad = 1.6 - c * 0.18 - r * 0.08;
      dots.push(
        <circle
          key={`${r}-${c}`}
          cx={16 + c * 8}
          cy={62 + r * 8}
          r={Math.max(0.5, rad)}
          strokeWidth={1}
          opacity={0.85}
        />,
      );
    }
  }
  return (
    <g {...S}>
      {/* 经纬地球 */}
      <circle cx="72" cy="42" r="26" strokeWidth={1.6} />
      <ellipse cx="72" cy="42" rx="11" ry="26" strokeWidth={1.3} />
      <path d="M46 42 H98 M72 16 V68" strokeWidth={1.1} opacity={0.6} />
      <path d="M52 27 q20 8 40 0 M52 57 q20 -8 40 0" strokeWidth={1} opacity={0.45} />
      {/* 网点 */}
      {dots}
      {/* 铅字行 */}
      <path d="M16 96 H104 M16 102 H78" strokeWidth={1.3} />
    </g>
  );
}

const MOTIFS: Record<FxKey, () => ReactNode> = {
  china: China,
  japan: Japan,
  mesopotamia: Mesopotamia,
  egypt: Egypt,
  islam: Islam,
  india: India,
  greece: Greece,
  rome: Rome,
  medieval: Medieval,
  steppe: Steppe,
  engraving: Engraving,
  maya: Maya,
  andean: Andean,
  africa: Africa,
  modern: Modern,
};

/**
 * 给所有 <path> 注入 pathLength=1，配合 CSS 的 stroke-dasharray:1 做「描线生长」。
 * 只处理 path（rect/circle 的 pathLength 兼容性不如 path 稳），其余元素原样返回。
 */
function withPathLength(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    const el = child as ReactElement<{ children?: ReactNode; pathLength?: number }>;
    const nextChildren = el.props.children === undefined ? undefined : withPathLength(el.props.children);
    if (el.type === 'path') {
      return cloneElement(el, { pathLength: 1 }, nextChildren);
    }
    if (nextChildren === el.props.children) return el;
    return cloneElement(el, undefined, nextChildren);
  });
}

export default function CivMotif({ fx, className }: CivMotifProps) {
  const render = MOTIFS[fx] ?? Modern;
  return (
    <svg
      viewBox="0 0 120 120"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      className={'civ-motif civ-motif--draw ' + (className ?? '')}
    >
      {withPathLength(render())}
    </svg>
  );
}
