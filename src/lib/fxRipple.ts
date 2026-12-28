/**
 * 水波反馈引擎：按压反馈与阅读刻度共用。
 * 波纹画在一个独立的固定层里并裁剪到目标矩形，绝不往 React 管理的元素里插节点，
 * 避免 reconcile 冲突。层内节点由本模块独占，React 只拥有一个空的容器。
 */

export type RippleKind = 'wave' | 'card' | 'dock' | 'seal' | 'link' | 'hero' | 'read';

let layer: HTMLDivElement | null = null;

function ensureLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'fx-touch-layer';
  layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  return layer;
}

export function disposeRippleLayer(): void {
  if (layer && layer.isConnected) layer.remove();
  layer = null;
}

/** 深色底（已选 chip / 朱印）用浅色波纹，否则看不见 */
function isDark(bg: string): boolean {
  const i = bg.indexOf('(');
  const j = bg.indexOf(')');
  if (i < 0 || j < 0) return false;
  const p = bg.slice(i + 1, j).split(',').map((s) => parseFloat(s));
  if (p.length < 3 || (p.length > 3 && p[3] < 0.5)) return false;
  return (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 < 0.4;
}

export interface RippleOptions {
  /** 裁剪到哪个元素；默认 el 自身（课程行传 .tl-card） */
  clipTo?: HTMLElement | null;
  /** 波纹浓度，0–1 */
  alpha?: number;
  /** 忽略元素强调色，用中性墨色（阅读刻度用） */
  neutral?: boolean;
}

export function spawnRipple(
  el: HTMLElement,
  x: number,
  y: number,
  kind: RippleKind,
  opts: RippleOptions = {},
): void {
  const host = ensureLayer();
  const clipEl = opts.clipTo ?? el;
  const r = clipEl.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;

  const dx = Math.max(x - r.left, r.right - x);
  const dy = Math.max(y - r.top, r.bottom - y);
  const size = Math.min(1100, Math.max(120, Math.round(Math.hypot(dx, dy) * 2)));

  const cs = getComputedStyle(clipEl);
  const elCs = getComputedStyle(el);
  const accent = elCs.getPropertyValue('--fx').trim() || elCs.getPropertyValue('--seal').trim();
  const alpha = opts.alpha ?? 0.28;

  const clip = document.createElement('span');
  clip.className = 'fx-press-clip';
  clip.style.left = `${r.left}px`;
  clip.style.top = `${r.top}px`;
  clip.style.width = `${r.width}px`;
  clip.style.height = `${r.height}px`;
  clip.style.borderRadius = cs.borderTopLeftRadius || '0px';

  const dot = document.createElement('i');
  dot.className = `fx-press fx-press--${kind}`;
  dot.style.left = `${x - r.left}px`;
  dot.style.top = `${y - r.top}px`;
  dot.style.width = `${size}px`;
  dot.style.height = `${size}px`;
  dot.style.margin = `${-size / 2}px 0 0 ${-size / 2}px`;

  if (opts.neutral) {
    dot.style.setProperty('--fx-press-accent', `rgba(59, 56, 50, ${alpha})`);
  } else if (isDark(cs.backgroundColor)) {
    dot.style.setProperty('--fx-press-accent', `rgba(255, 250, 240, ${Math.min(0.5, alpha + 0.06)})`);
  } else if (accent) {
    dot.style.setProperty('--fx-press-accent', `color-mix(in srgb, ${accent} ${Math.round(alpha * 100)}%, transparent)`);
  } else {
    dot.style.setProperty('--fx-press-accent', `rgba(59, 56, 50, ${alpha})`);
  }

  clip.appendChild(dot);
  host.appendChild(clip);

  const done = () => {
    if (clip.isConnected) clip.remove();
  };
  dot.addEventListener('animationend', done, { once: true });
  window.setTimeout(done, 1200);
}
