/**
 * 海岸线解析：把 atlas.map.coast（1000×500 等距圆柱投影空间的 SVG path）
 * 拆成独立多边形，换算到目标贴图尺寸。仅依赖绝对 M / L / Z 指令。
 */

export interface CoastPolygon {
  /** 扁平坐标 [x0, y0, x1, y1, ...]，已换算到目标宽高 */
  points: number[];
  /** 是否以 Z 闭合 */
  closed: boolean;
  /** 顶点数 */
  count: number;
}

const TOKEN = /([MLZ])([^MLZ]*)/g;
const NUM = /-?\d+(?:\.\d+)?/g;

/**
 * 解析海岸线 path。
 * - 每个子路径独立成多边形，绝不把所有子路径拼进同一个 Path2D，避免环绕数把海面填反；
 * - 顶点钳制在画布内，跨 ±180° 的异常子路径（横向跨度 > 90% 宽度）与退化成线的贴边子路径直接丢弃，
 *   防止出现横贯整个球面的错误填充；
 * - mapW / mapH 是原始投影空间尺寸（默认 1000×500）。
 */
export function parseCoastPath(
  d: string,
  width: number,
  height: number,
  mapW = 1000,
  mapH = 500,
): CoastPolygon[] {
  const out: CoastPolygon[] = [];
  if (!d || width <= 0 || height <= 0) return out;
  const sx = width / (mapW || 1000);
  const sy = height / (mapH || 500);
  const clampX = (v: number) => (v < 0 ? 0 : v > width ? width : v);
  const clampY = (v: number) => (v < 0 ? 0 : v > height ? height : v);

  let cur: number[] = [];
  let closed = false;

  const flush = () => {
    if (cur.length >= 6) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < cur.length; i += 2) {
        const x = cur[i];
        const y = cur[i + 1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const spanX = maxX - minX;
      const spanY = maxY - minY;
      const degenerate = spanX < 0.5 || spanY < 0.5;
      const wraps = spanX > width * 0.9;
      if (!degenerate && !wraps) {
        out.push({ points: cur.slice(), closed, count: cur.length / 2 });
      }
    }
    cur = [];
    closed = false;
  };

  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null = null;
  while ((m = TOKEN.exec(d))) {
    const cmd = m[1];
    const nums = m[2].match(NUM) || [];
    if (cmd === 'M') {
      flush();
      if (nums.length >= 2) {
        cur.push(clampX(Number(nums[0]) * sx), clampY(Number(nums[1]) * sy));
        // 同一子路径里 M 后若还有坐标对，按隐式 L 处理
        for (let i = 2; i + 1 < nums.length; i += 2) {
          cur.push(clampX(Number(nums[i]) * sx), clampY(Number(nums[i + 1]) * sy));
        }
      }
    } else if (cmd === 'L') {
      for (let i = 0; i + 1 < nums.length; i += 2) {
        cur.push(clampX(Number(nums[i]) * sx), clampY(Number(nums[i + 1]) * sy));
      }
    } else if (cmd === 'Z') {
      closed = true;
    }
  }
  flush();
  return out;
}

/** 把多边形顶点写入当前 canvas 路径（调用前自行 beginPath） */
export function tracePolygon(ctx: CanvasRenderingContext2D, poly: CoastPolygon): void {
  const pts = poly.points;
  if (pts.length < 4) return;
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i + 1 < pts.length; i += 2) {
    ctx.lineTo(pts[i], pts[i + 1]);
  }
  if (poly.closed !== false) ctx.closePath();
}
