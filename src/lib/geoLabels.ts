/**
 * 球面地名：从 atlas 汇总文明名 / 历史地名 / 今日之地，
 * 去重后在贴图像素空间做贪心防重叠排版（引线 + 分级让位）。
 */
import type { AtlasData } from './data';

export type GeoLabelKind = 'civ' | 'era' | 'today';

export interface GeoLabel {
  key: string;
  name: string;
  lon: number;
  lat: number;
  kind: GeoLabelKind;
  color?: string;
  /** 优先级：civ 3 > era 2 > today 1 */
  priority: number;
  /** 相对主字号的倍率 */
  scale: number;
}

export interface PlacedGeoLabel extends GeoLabel {
  /** 锚点（经纬度对应的贴图像素） */
  ax: number;
  ay: number;
  /** 文本中心（贴图像素） */
  x: number;
  y: number;
  fontSize: number;
  /** 纬度横向拉伸补偿：1 / cos(lat)，限制在 1–1.7 */
  stretch: number;
  /** 文本在贴图上的宽 / 高（含 1.08 行高） */
  w: number;
  h: number;
  /** 文本是否被偏移离开锚点（需要画引线） */
  leader: boolean;
}

export interface LayoutOptions {
  width: number;
  height: number;
  /** 主字号（贴图像素），默认 height * 0.045 */
  primarySize?: number;
}

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;

function normName(name: string): string {
  return name.replace(/[\s·・•（）()]/g, '');
}

/** 估算一行文字的宽度（CJK 记 1 em，拉丁大写 0.68 em，其余 0.56 em） */
export function measureLabelWidth(name: string, fontSize: number): number {
  let units = 0;
  for (const ch of name) {
    if (CJK.test(ch)) units += 1;
    else if (ch >= 'A' && ch <= 'Z') units += 0.68;
    else units += 0.56;
  }
  return units * fontSize;
}

/** 从 atlas 汇总地名（同名只保留最高优先级的一条：文明 > 历史地名 > 今日之地） */
export function buildGeoLabels(atlas: AtlasData): GeoLabel[] {
  const out: GeoLabel[] = [];
  const seen = new Set<string>();
  const add = (l: GeoLabel) => {
    const k = normName(l.name);
    if (!k || seen.has(k)) return;
    seen.add(k);
    out.push(l);
  };

  const mapW = atlas.map.width || 1000;
  const mapH = atlas.map.height || 500;
  atlas.civs.forEach((c) => {
    const lon = (c.x / mapW) * 360 - 180;
    const lat = 90 - (c.y / mapH) * 180;
    add({ key: 'civ:' + c.id, name: c.name, lon, lat, kind: 'civ', color: c.color, priority: 3, scale: 1 });
  });
  atlas.eras.forEach((era, ei) => {
    era.spots.forEach((sp, si) => {
      add({
        key: 'era:' + ei + ':' + si,
        name: sp.name,
        lon: sp.lon,
        lat: sp.lat,
        kind: 'era',
        color: sp.color,
        priority: 2,
        scale: 0.78,
      });
    });
  });
  atlas.todayPlaces.forEach((pl, pi) => {
    add({ key: 'today:' + pi, name: pl.name, lon: pl.lon, lat: pl.lat, kind: 'today', priority: 1, scale: 0.72 });
  });

  return out;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/**
 * 贪心排版：按优先级依次落位；每个地名依次尝试正上 / 正下 / 左右 / 四角 / 更远的位置，
 * 取第一个不与已落位文字框、所有锚点保护圆相交且不出画布的位置；全部冲突则让位不画。
 */
export function layoutGeoLabels(labels: GeoLabel[], opts: LayoutOptions): PlacedGeoLabel[] {
  const W = opts.width;
  const H = opts.height;
  const primary = opts.primarySize ?? H * 0.045;
  const sorted = [...labels].sort((a, b) => b.priority - a.priority || b.name.length - a.name.length);
  const placed: PlacedGeoLabel[] = [];
  const boxes: Box[] = [];

  // 文明在 3D 场景里有一颗半径 0.058 的光晕球（脉动到约 4° 视角），贴图地名要为它留出净空
  const haloClear = (W / 360) * 3.6;
  const dotR = primary * 0.3;
  const dots: Box[] = [];
  for (const l of sorted) {
    const ax = ((l.lon + 180) / 360) * W;
    const ay = ((90 - l.lat) / 180) * H;
    const r = l.kind === 'civ' ? haloClear * 0.92 : dotR;
    dots.push({ x0: ax - r, x1: ax + r, y0: ay - r, y1: ay + r });
  }

  for (const l of sorted) {
    const ax = ((l.lon + 180) / 360) * W;
    const ay = ((90 - l.lat) / 180) * H;
    // 极区经度收缩太厉害，不画文字
    if (ay < H * 0.045 || ay > H * 0.955) continue;
    const fontSize = primary * l.scale;
    const cosLat = Math.cos((Math.max(-80, Math.min(80, l.lat)) * Math.PI) / 180);
    const stretch = Math.min(1.7, 1 / Math.max(0.6, cosLat));
    const w = measureLabelWidth(l.name, fontSize) * stretch;
    const h = fontSize * 1.08;
    // 贴图空间留白取大一点：地名转到球体边缘会被经度方向压缩，靠边时也不会互相贴住
    const padX = fontSize * 0.36;
    const padY = fontSize * 0.2;
    const gap =
      l.kind === 'civ' ? Math.max(fontSize * 0.62, haloClear + fontSize * 0.28) : fontSize * 0.62;
    const step = fontSize * 1.05;
    const candidates: [number, number][] = [
      [0, -(gap + h * 0.5 + padY)],
      [0, gap + h * 0.5 + padY],
      [-(w * 0.5 + gap), 0],
      [w * 0.5 + gap, 0],
      [-(w * 0.5 + fontSize * 0.4), -(h * 0.55 + gap * 0.5)],
      [w * 0.5 + fontSize * 0.4, -(h * 0.55 + gap * 0.5)],
      [-(w * 0.5 + fontSize * 0.4), h * 0.55 + gap * 0.5],
      [w * 0.5 + fontSize * 0.4, h * 0.55 + gap * 0.5],
      [0, -(gap + h * 0.5 + step * 1.5)],
      [0, gap + h * 0.5 + step * 1.5],
      [-(w * 0.5 + step * 1.1), -(h * 0.5 + step * 1.0)],
      [w * 0.5 + step * 1.1, -(h * 0.5 + step * 1.0)],
      [-(w * 0.5 + step * 1.1), h * 0.5 + step * 1.0],
      [w * 0.5 + step * 1.1, h * 0.5 + step * 1.0],
    ];

    let chosen: { x: number; y: number; box: Box } | null = null;
    for (const [ox, oy] of candidates) {
      const cx = ax + ox;
      const cy = ay + oy;
      const box: Box = {
        x0: cx - w * 0.5 - padX,
        x1: cx + w * 0.5 + padX,
        y0: cy - h * 0.5 - padY,
        y1: cy + h * 0.5 + padY,
      };
      if (box.x0 < W * 0.004 || box.x1 > W * 0.996 || box.y0 < H * 0.008 || box.y1 > H * 0.992) continue;
      let hit = false;
      for (const b of boxes) {
        if (overlaps(box, b)) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (const d of dots) {
          if (overlaps(box, d)) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        chosen = { x: cx, y: cy, box };
        break;
      }
    }
    if (!chosen) continue;

    boxes.push(chosen.box);
    placed.push({
      ...l,
      ax,
      ay,
      x: chosen.x,
      y: chosen.y,
      fontSize,
      stretch,
      w,
      h,
      leader: Math.hypot(chosen.x - ax, chosen.y - ay) > gap + h * 0.5 - 0.01,
    });
  }
  return placed;
}
