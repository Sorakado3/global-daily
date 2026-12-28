/**
 * 程序化「纸本水墨」地球贴图：宣纸底 + 墨晕 + 笔触 + 陆地淡底 / 墨线海岸 + 完整经纬网 + 球面地名。
 * 不加载任何外部资源；分辨率按指针类型分档（粗指针 2048×1024，其余 4096×2048）。
 */
import * as THREE from 'three';
import type { AtlasData } from './data';
import { parseCoastPath, tracePolygon } from './landmass';
import { buildGeoLabels, layoutGeoLabels, type PlacedGeoLabel } from './geoLabels';

export interface GlobeTextureSize {
  width: number;
  height: number;
  coarse: boolean;
}

/** 粗指针（触屏）→ 2048×1024；其余 → 4096×2048 */
export function pickGlobeTextureSize(): GlobeTextureSize {
  let coarse = false;
  try {
    coarse =
      window.matchMedia('(pointer: coarse)').matches ||
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  } catch {
    coarse = false;
  }
  if (!coarse) {
    try {
      coarse = (navigator.maxTouchPoints || 0) > 0 && window.matchMedia('(hover: none)').matches;
    } catch {
      coarse = false;
    }
  }
  return coarse ? { width: 2048, height: 1024, coarse: true } : { width: 4096, height: 2048, coarse: false };
}

function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GlobeCanvasOptions {
  width: number;
  height: number;
  atlas: AtlasData;
  /** 主字号（贴图像素），默认 height * 0.045 */
  primarySize?: number;
  /** 是否绘制纸底晕染 / 颗粒（默认 true） */
  paper?: boolean;
}

const LABEL_FONT =
  '"Songti SC","STSong","SimSun","Noto Serif CJK SC","Source Han Serif SC","Songti TC",serif';

/** 生成地球贴图画布（纯 2D canvas，无网络请求） */
export function buildGlobeCanvas(opts: GlobeCanvasOptions): HTMLCanvasElement {
  const { width: w, height: h, atlas } = opts;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rnd = mulberry32(20240118);
  /** 以旧 1024×512 贴图为基准的比例（4096 → 4，2048 → 2） */
  const k = w / 1024;

  /* ---------- 1. 宣纸底 ---------- */
  ctx.fillStyle = '#f2ecdf';
  ctx.fillRect(0, 0, w, h);
  const warm = ctx.createLinearGradient(0, 0, 0, h);
  warm.addColorStop(0, 'rgba(255,251,240,.55)');
  warm.addColorStop(0.5, 'rgba(237,229,212,.25)');
  warm.addColorStop(1, 'rgba(224,214,195,.5)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);

  if (opts.paper !== false) {
    // 淡墨晕染
    const blobs = Math.round(64 * k);
    for (let i = 0; i < blobs; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = (30 + rnd() * 150) * k;
      const rad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.02 + rnd() * 0.045;
      rad.addColorStop(0, 'rgba(72,84,94,' + a.toFixed(3) + ')');
      rad.addColorStop(1, 'rgba(72,84,94,0)');
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 水墨笔触
    ctx.lineCap = 'round';
    const strokes = Math.round(26 * k);
    for (let i = 0; i < strokes; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const len = (40 + rnd() * 170) * k;
      const ang = rnd() * Math.PI * 2;
      const a = 0.025 + rnd() * 0.04;
      ctx.strokeStyle = 'rgba(44,40,34,' + a.toFixed(3) + ')';
      ctx.lineWidth = (1 + rnd() * 4) * k * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 30 * k,
        y + Math.sin(ang) * len * 0.5 + (rnd() - 0.5) * 30 * k,
        x + Math.cos(ang) * len,
        y + Math.sin(ang) * len,
      );
      ctx.stroke();
    }
  }

  /* ---------- 2. 陆地：淡色填充 + 墨线海岸 ---------- */
  const polys = parseCoastPath(atlas.map.coast, w, h, atlas.map.width || 1000, atlas.map.height || 500);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 陆地淡底：比纸面略深的暖灰，保留宣纸透感（不做写实卫星色）
  ctx.fillStyle = 'rgba(188,172,140,0.34)';
  for (const p of polys) {
    ctx.beginPath();
    tracePolygon(ctx, p);
    ctx.fill();
  }
  // 海岸外扩淡墨晕（纸本洇墨感）
  ctx.strokeStyle = 'rgba(58,52,42,0.085)';
  ctx.lineWidth = Math.max(2, h * 0.0062);
  for (const p of polys) {
    ctx.beginPath();
    tracePolygon(ctx, p);
    ctx.stroke();
  }

  /* ---------- 3. 完整经纬网（先画在陆地上，海岸线随后压在上面） ---------- */
  const lonX = (lon: number) => ((lon + 180) / 360) * w;
  const latY = (lat: number) => ((90 - lat) / 180) * h;

  const drawParallel = (lat: number) => {
    ctx.beginPath();
    ctx.moveTo(0, latY(lat));
    ctx.lineTo(w, latY(lat));
    ctx.stroke();
  };
  const drawMeridian = (lon: number) => {
    ctx.beginPath();
    ctx.moveTo(lonX(lon), 0);
    ctx.lineTo(lonX(lon), h);
    ctx.stroke();
  };

  // 次经纬线：每 15°（跳过 30° 整数倍与回归线 / 极圈）
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(58,52,42,0.125)';
  ctx.lineWidth = Math.max(1, h * 0.00105);
  for (let lon = -180; lon <= 180; lon += 15) {
    if (Math.abs(lon) % 30 === 0) continue;
    drawMeridian(lon);
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    if (Math.abs(lat) % 30 === 0) continue;
    drawParallel(lat);
  }

  // 回归线 / 极圈：虚线赭墨
  ctx.setLineDash([h * 0.012, h * 0.009]);
  ctx.strokeStyle = 'rgba(128,96,48,0.4)';
  ctx.lineWidth = Math.max(1.2, h * 0.00155);
  for (const lat of [23.436, -23.436, 66.564, -66.564]) {
    drawParallel(lat);
  }
  ctx.setLineDash([]);

  // 主经纬线：每 30°
  ctx.strokeStyle = 'rgba(54,48,38,0.27)';
  ctx.lineWidth = Math.max(1.5, h * 0.00185);
  for (let lon = -180; lon <= 180; lon += 30) drawMeridian(lon);
  for (let lat = -60; lat <= 60; lat += 30) {
    if (lat === 0) continue;
    drawParallel(lat);
  }

  // 本初子午线略重一点，作为纵向基准
  ctx.strokeStyle = 'rgba(54,48,38,0.34)';
  ctx.lineWidth = Math.max(1.6, h * 0.0021);
  drawMeridian(0);

  // 赤道：朱砂红
  ctx.strokeStyle = 'rgba(150,40,32,0.42)';
  ctx.lineWidth = Math.max(1.8, h * 0.0025);
  drawParallel(0);

  // 海岸墨线（压在经纬网上，保证陆地轮廓清楚）
  ctx.strokeStyle = 'rgba(46,40,32,0.64)';
  ctx.lineWidth = Math.max(1.2, h * 0.00225);
  for (const p of polys) {
    ctx.beginPath();
    tracePolygon(ctx, p);
    ctx.stroke();
  }

  /* ---------- 4. 纸屑颗粒 ---------- */
  if (opts.paper !== false) {
    const grains = Math.round(3000 * k);
    for (let i = 0; i < grains; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const a = 0.02 + rnd() * 0.045;
      ctx.fillStyle = 'rgba(70,62,50,' + a.toFixed(3) + ')';
      const s = Math.max(1, Math.round(k * 0.75));
      ctx.fillRect(x, y, s, s);
    }
  }

  /* ---------- 5. 球面地名 ---------- */
  const labels = buildGeoLabels(atlas);
  const placed = layoutGeoLabels(labels, { width: w, height: h, primarySize: opts.primarySize ?? h * 0.045 });

  // 5a. 引线与锚点小标记
  for (const p of placed) {
    if (p.leader) {
      const dx = p.x - p.ax;
      const dy = p.y - p.ay;
      const len = Math.hypot(dx, dy) || 1;
      // 引线从锚点画到文字框内侧边缘附近，留出呼吸间隙
      const ex = p.ax + (dx / len) * Math.max(0, len - Math.min(p.h, p.w) * 0.42);
      const ey = p.ay + (dy / len) * Math.max(0, len - Math.min(p.h, p.w) * 0.42);
      ctx.strokeStyle = 'rgba(64,56,44,0.46)';
      ctx.lineWidth = Math.max(1, h * 0.00065);
      ctx.beginPath();
      ctx.moveTo(p.ax, p.ay);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    const r =
      p.kind === 'civ' ? Math.max(2.5, h * 0.0036) : p.kind === 'era' ? Math.max(2, h * 0.0027) : Math.max(2, h * 0.0029);
    ctx.beginPath();
    ctx.arc(p.ax, p.ay, r, 0, Math.PI * 2);
    if (p.kind === 'civ') {
      ctx.fillStyle = p.color || '#b5322b';
      ctx.fill();
      ctx.lineWidth = Math.max(1, h * 0.0007);
      ctx.strokeStyle = 'rgba(248,243,231,0.9)';
      ctx.stroke();
    } else if (p.kind === 'era') {
      ctx.fillStyle = p.color || '#8a6a2f';
      ctx.globalAlpha = 0.8;
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#b5322b';
      ctx.fill();
    }
  }

  // 5b. 文字（先宣纸色描边再填墨色，随球面一起转）
  const drawOne = (p: PlacedGeoLabel, dx: number) => {
    const fs = p.fontSize;
    ctx.save();
    ctx.translate(p.x + dx, p.y);
    ctx.scale(p.stretch, 1);
    ctx.font =
      (p.kind === 'civ' ? '700 ' : p.kind === 'era' ? '600 ' : '500 ') + fs.toFixed(1) + 'px ' + LABEL_FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = p.kind === 'civ' ? fs * 0.2 : fs * 0.16;
    ctx.strokeStyle = p.kind === 'civ' ? 'rgba(246,241,229,0.94)' : 'rgba(244,239,227,0.86)';
    ctx.strokeText(p.name, 0, 0);
    ctx.fillStyle = p.kind === 'civ' ? '#231e18' : p.kind === 'era' ? '#56422a' : '#6f352c';
    ctx.fillText(p.name, 0, 0);
    ctx.restore();
  };
  for (const p of placed) {
    drawOne(p, 0);
    // 经度接缝附近：在另一侧补画一份，转动时不会突然缺字
    if (p.ax < w * 0.06) drawOne(p, w);
    else if (p.ax > w * 0.94) drawOne(p, -w);
  }

  return canvas;
}

/** 生成 three.js 贴图（SRGB，经度方向可重复以避免接缝渗色） */
export function makeGlobeTexture(atlas: AtlasData, size: GlobeTextureSize, anisotropy = 4): THREE.CanvasTexture {
  // 主字号按档位取：球面在 4096 档约显示 500 CSS px 直径、2048 档约 350 px，
  // 两档字号都校准到主地名约 12 CSS px 高，同时保留次级地名让位后的分级显示。
  const primarySize = size.height * (size.coarse ? 0.0215 : 0.0155);
  const canvas = buildGlobeCanvas({ width: size.width, height: size.height, atlas, primarySize });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
