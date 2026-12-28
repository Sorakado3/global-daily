import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import * as THREE from 'three';
import '../globe-view.css';
import type { AtlasData, TimelineData } from '../lib/data';
import { civFx, fxMeta } from '../lib/civFx';
import { makeGlobeTexture, pickGlobeTextureSize } from '../lib/globeTexture';

export interface GlobeViewProps {
  atlas: AtlasData;
  timeline: TimelineData;
  onOpenLesson: (lessonNo: number) => void;
}

/* ------------------------------ 常量与工具 ------------------------------ */

const R = 1;
const DEG = Math.PI / 180;
const PITCH_LIMIT = 70 * DEG;
const MIN_DIST = 1.55;
const MAX_DIST = 4.8;
const INTRO_DUR = 0.8;
const FOCUS_DUR = 0.75;
/** 筛选 / 选中 opacity 过渡（秒） */
const LOOK_TRANS = 0.25;
/** 选中文明时关系线生长时长（秒） */
const GROW_DUR = 0.6;
/** 节点 halo 呼吸周期（秒） */
const PULSE_PERIOD = 2.4;
/** fly-to 推进感：距离先拉远 6% 再回落 */
const FOCUS_PUSH = 0.06;
/** 流光亮点沿关系线循环周期（秒） */
const FLOW_PERIOD = 3;

const GOLD = new THREE.Color('#c39a4e');
const GOLD_SOFT = new THREE.Color('#d9b169');
const Z_AXIS = new THREE.Vector3(0, 0, 1);

type CivNodeT = AtlasData['civs'][number];

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

/** ease-out 三次缓动，用于入场与相机转向 */
function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** 地图坐标 -> 经纬度（与 AtlasPage 的 ll2xy 互逆） */
function lonLatOf(civ: CivNodeT): { lon: number; lat: number } {
  const lon = (civ.x / 1000) * 360 - 180;
  const lat = 90 - (civ.y / 500) * 180;
  return { lon, lat };
}

/** 经纬度 -> 球面坐标 */
function toVec(lon: number, lat: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * DEG;
  const theta = (lon + 180) * DEG;
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function shortestAngle(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}

/** 解析 linkTypes 的 dash 字符串，如 "5 4" */
function parseDash(dash?: string): { d: number; g: number } {
  if (!dash) return { d: 0, g: 0 };
  const parts = dash
    .trim()
    .split(/[\s,]+/)
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n));
  const d = parts.length > 0 ? parts[0] : 4;
  const g = parts.length > 1 ? parts[1] : 4;
  return { d: d * 0.016, g: g * 0.016 };
}

/** 读取当前动效偏好（系统减少动效 或 html[data-fx="off"]）：React 侧用于跳过过渡计时 */
function motionOffNow(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return document.documentElement.dataset.fx === 'off';
  } catch {
    return false;
  }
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

/** 柔和的圆形辉光贴图（用于尘埃颗粒与球体外的暖色光晕），无外部资源 */
function makeGlowTexture(): THREE.CanvasTexture {
  const s = 128;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,246,214,0.72)');
    g.addColorStop(0.55, 'rgba(232,196,124,0.22)');
    g.addColorStop(1, 'rgba(214,176,104,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface SceneApi {
  select: (id: string | null) => void;
  setFilter: (ids: Set<string> | null) => void;
}

/* ------------------------------ 组件 ------------------------------ */

export default function GlobeView({ atlas, timeline, onOpenLesson }: GlobeViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [period, setPeriod] = useState<string>('all');
  const [fallback, setFallback] = useState(false);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<SceneApi | null>(null);
  const atlasRef = useRef(atlas);
  atlasRef.current = atlas;
  const selectRef = useRef<(id: string | null) => void>(() => {});
  selectRef.current = setSelectedId;
  const shadeRef = useRef<HTMLDivElement | null>(null);
  /** 信息卡当前展示的文明：切换时先淡出旧内容再替换，形成 160ms 的卷宗翻页 */
  const [cardNode, setCardNode] = useState<CivNodeT | null>(null);
  const [cardOut, setCardOut] = useState(false);
  const cardTimer = useRef<number | null>(null);

  /** 断代选项：文明自身的 period 与 timeline.periods 对齐，同时补上 atlas.periods 中独有的断代 */
  const periodOptions = useMemo(() => {
    const out: { id: string; label: string; range: string }[] = [];
    const seen = new Set<string>();
    timeline.periods.forEach((p) => {
      out.push({ id: p.id, label: p.label, range: p.range });
      seen.add(p.id);
    });
    atlas.periods.forEach((p) => {
      if (!seen.has(p.id)) {
        out.push({ id: p.id, label: p.label, range: p.range });
        seen.add(p.id);
      }
    });
    return out;
  }, [atlas.periods, timeline.periods]);

  const lessonNumbers = useMemo(() => new Set(timeline.lessons.map((l) => l.lesson)), [timeline.lessons]);

  const lessonNoOf = (civ: CivNodeT | null | undefined): number | null => {
    if (!civ || !civ.lesson) return null;
    const n = Number(String(civ.lesson).replace(/\D/g, ''));
    if (!Number.isFinite(n) || n <= 0) return null;
    return lessonNumbers.has(n) ? n : null;
  };

  const selected = useMemo(
    () => atlas.civs.find((c) => c.id === selectedId) ?? null,
    [atlas.civs, selectedId],
  );

  useEffect(() => {
    if (cardTimer.current !== null) {
      window.clearTimeout(cardTimer.current);
      cardTimer.current = null;
    }
    if (!selected) {
      setCardNode(null);
      setCardOut(false);
      return undefined;
    }
    if (motionOffNow() || !cardNode) {
      setCardNode(selected);
      setCardOut(false);
      return undefined;
    }
    setCardOut(true);
    cardTimer.current = window.setTimeout(() => {
      cardTimer.current = null;
      setCardNode(selected);
      setCardOut(false);
    }, 160);
    return () => {
      if (cardTimer.current !== null) {
        window.clearTimeout(cardTimer.current);
        cardTimer.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const highlightedIds = useMemo(() => {
    if (period === 'all') return null;
    const set = new Set<string>();
    atlas.civs.forEach((c) => {
      if (c.period === period) set.add(c.id);
    });
    return set;
  }, [atlas.civs, period]);

  const selectedPeriod = useMemo(() => {
    if (!cardNode) return null;
    return periodOptions.find((p) => p.id === cardNode.period) ?? null;
  }, [cardNode, periodOptions]);

  const selectedLinks = useMemo(() => {
    if (!cardNode) return [];
    return atlas.links.filter((e) => e.from === cardNode.id || e.to === cardNode.id);
  }, [atlas.links, cardNode]);

  /** 信息卡卷宗：文明纹样带配色取 civFx，编号取 atlas 中的序位 */
  const cardFx = cardNode ? fxMeta(civFx(cardNode)) : null;
  const cardNo = useMemo(
    () => (cardNode ? atlas.civs.findIndex((c) => c.id === cardNode.id) + 1 : 0),
    [atlas.civs, cardNode],
  );
  const cardStyle = cardFx
    ? ({ '--fx': cardFx.accent, '--fx-soft': cardFx.soft, '--fx-deep': cardFx.deep } as CSSProperties)
    : undefined;

  const fallbackCivs = useMemo(
    () => atlas.civs.filter((c) => lessonNoOf(c) !== null).slice(0, 8),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [atlas.civs, lessonNumbers],
  );

  /** 降级用的静态平面星图：经纬网 + 关系弧 + 文明节点（纯 SVG，不依赖 WebGL） */
  const fallbackSky = useMemo(() => {
    const byId = new Map(atlas.civs.map((c) => [c.id, c]));
    const paths: { key: string; d: string; color: string; width: number; dash?: string }[] = [];
    atlas.links.forEach((e) => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const bend = Math.min(46, len * 0.16);
      const cx = (a.x + b.x) / 2 + (-dy / len) * bend;
      const cy = (a.y + b.y) / 2 + (dx / len) * bend;
      const st = atlas.linkTypes[e.type];
      paths.push({
        key: e.from + '-' + e.to + '-' + e.type,
        d:
          'M ' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) +
          ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) +
          ' ' + b.x.toFixed(1) + ' ' + b.y.toFixed(1),
        color: (st && st.color) || '#8a8377',
        width: (st && st.width) || 1.2,
        dash: st && st.dash ? '5 4' : undefined,
      });
    });
    return paths;
  }, [atlas.civs, atlas.links, atlas.linkTypes]);

  /* ---------------- three.js 初始化（只跑一次） ---------------- */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
    let contextLost = false;
    let raf = 0;
    let rendererForCleanup: THREE.WebGLRenderer | null = null;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    const disposables: { dispose: () => void }[] = [];

    try {
      const probe = document.createElement('canvas');
      const ctx = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!ctx) {
        setFallback(true);
        return;
      }

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      rendererForCleanup = renderer;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, 0);

      const canvas = renderer.domElement;
      canvas.className = 'globe-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.touchAction = 'none';
      mount.appendChild(canvas);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      let camDist = 3;
      camera.position.set(0, 0, camDist);

      scene.add(new THREE.AmbientLight(0xfff6e8, 1.45));
      const key = new THREE.DirectionalLight(0xfff2dc, 1.05);
      key.position.set(2.5, 3, 4);
      scene.add(key);
      const fill = new THREE.DirectionalLight(0x93a9bb, 0.4);
      fill.position.set(-3, -1.5, -2);
      scene.add(fill);

      const group = new THREE.Group();
      group.rotation.order = 'YXZ';
      scene.add(group);

      /* ---- 大气光晕：球外暖金光环（背面壳 + 菲涅尔）+ 背景柔光 ---- */
      const haloUniforms = {
        uColor: { value: new THREE.Color('#d9b169') },
        uStrength: { value: 0.62 },
      };
      const haloMat = new THREE.ShaderMaterial({
        uniforms: haloUniforms,
        vertexShader:
          'varying vec3 vN; varying vec3 vV;' +
          'void main(){ vec4 wp = modelMatrix * vec4(position,1.0);' +
          'vN = normalize(mat3(modelMatrix) * normal);' +
          'vV = normalize(cameraPosition - wp.xyz);' +
          'gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader:
          'uniform vec3 uColor; uniform float uStrength; varying vec3 vN; varying vec3 vV;' +
          // 壳自身轮廓处（d→0）淡出为 0，贴近球体轮廓（d≈0.42）最亮；内侧被不透明球体遮住，形成柔和大气晕
          'void main(){ float d = abs(dot(normalize(vN), normalize(vV)));' +
          ' float f = smoothstep(0.0, 0.42, d) * (0.55 + 0.45 * d);' +
          'gl_FragColor = vec4(uColor, f * uStrength); }',
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      });
      disposables.push(haloMat);
      const haloShell = new THREE.Mesh(new THREE.SphereGeometry(R * 1.1, 64, 40), haloMat);
      haloShell.renderOrder = 4;
      disposables.push(haloShell.geometry);
      group.add(haloShell);

      const glowTex = makeGlowTexture();
      disposables.push(glowTex);
      const auraMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color('#e3bd78'),
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      disposables.push(auraMat);
      const aura = new THREE.Sprite(auraMat);
      aura.scale.set(3.6, 3.6, 1);
      aura.position.set(0, 0, -1.15);
      aura.renderOrder = 0;
      scene.add(aura);

      // 球体（纸本水墨地图）：不透明 + 写深度，真正遮挡后半球的光点 / 关系线 / 弧线
      const texSize = pickGlobeTextureSize();
      const tex = makeGlobeTexture(atlasRef.current, texSize, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
      disposables.push(tex);
      const sphereGeo = new THREE.SphereGeometry(R, 96, 64);
      const sphereMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.94,
        metalness: 0,
        transparent: false,
        depthWrite: true,
      });
      disposables.push(sphereGeo, sphereMat);
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.renderOrder = 0;
      group.add(sphere);

      /* ---- 暗金经纬壳：始终添加（移动端只有壳，不加 shader），随球体反向缓慢自转 ---- */
      const shellR = R * 1.008;
      const shellPts: number[] = [];
      for (let lat = -60; lat <= 60; lat += 30) {
        const phi = (90 - lat) * DEG;
        const rr = shellR * Math.sin(phi);
        const y = shellR * Math.cos(phi);
        const steps = 72;
        for (let i = 0; i < steps; i++) {
          const a0 = (i / steps) * Math.PI * 2;
          const a1 = ((i + 1) / steps) * Math.PI * 2;
          shellPts.push(rr * Math.cos(a0), y, rr * Math.sin(a0), rr * Math.cos(a1), y, rr * Math.sin(a1));
        }
      }
      for (let lon = -180; lon < 180; lon += 30) {
        const theta = (lon + 180) * DEG;
        const steps = 36;
        for (let i = 0; i < steps; i++) {
          const p0 = (i / steps) * Math.PI;
          const p1 = ((i + 1) / steps) * Math.PI;
          shellPts.push(
            -shellR * Math.sin(p0) * Math.cos(theta),
            shellR * Math.cos(p0),
            shellR * Math.sin(p0) * Math.sin(theta),
            -shellR * Math.sin(p1) * Math.cos(theta),
            shellR * Math.cos(p1),
            shellR * Math.sin(p1) * Math.sin(theta),
          );
        }
      }
      const shellGeo = new THREE.BufferGeometry();
      shellGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(shellPts), 3));
      const shellMat = new THREE.LineBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        depthTest: true,
      });
      disposables.push(shellGeo, shellMat);
      const shell = new THREE.LineSegments(shellGeo, shellMat);
      shell.renderOrder = 2;
      group.add(shell);

      /* ---- 晨昏渐变：按太阳方向的明暗罩层，仅桌面端（移动端不启用 shader） ---- */
      let compact = false;
      try {
        compact = window.matchMedia('(max-width: 760px)').matches;
      } catch {
        compact = window.innerWidth <= 760;
      }
      let termMat: THREE.ShaderMaterial | null = null;
      if (!compact) {
        termMat = new THREE.ShaderMaterial({
          uniforms: {
            uSun: { value: new THREE.Vector3(0.62, 0.34, 0.7).normalize() },
            uDay: { value: new THREE.Color('#fff3d6') },
            uNight: { value: new THREE.Color('#1c1a17') },
          },
          vertexShader:
            'varying vec3 vWN;' +
            'void main(){ vWN = normalize(mat3(modelMatrix) * normal);' +
            ' gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
          fragmentShader:
            'uniform vec3 uSun; uniform vec3 uDay; uniform vec3 uNight; varying vec3 vWN;' +
            'void main(){ vec3 n = normalize(vWN);' +
            ' float d = dot(n, normalize(uSun));' +
            ' float day = smoothstep(-0.05, 0.55, d);' +
            ' float night = smoothstep(0.12, -0.28, d);' +
            ' vec3 col = mix(uNight, uDay, day);' +
            ' float a = day * 0.07 + night * 0.22;' +
            ' gl_FragColor = vec4(col, a); }',
          transparent: true,
          depthWrite: false,
          depthTest: true,
        });
        disposables.push(termMat);
        const termGeo = new THREE.SphereGeometry(R * 1.016, 48, 32);
        disposables.push(termGeo);
        const term = new THREE.Mesh(termGeo, termMat);
        term.renderOrder = 3;
        group.add(term);
      }

      /* ---- 星尘轨道：细金椭圆 + 巡游金点 + 漂浮尘埃 ---- */
      const orbitGroup = new THREE.Group();
      group.add(orbitGroup);

      const makeOrbit = (radius: number, squash: number, rx: number, rz: number, opacity: number) => {
        const pts: THREE.Vector3[] = [];
        const seg = 160;
        for (let i = 0; i < seg; i++) {
          const a = (i / seg) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius * squash, 0));
        }
        const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
        // 细线改为带辉光的细管：芯管 + 更宽更淡的辉光管
        const geo = new THREE.TubeGeometry(curve, 180, 0.0034, 5, true);
        const mat = new THREE.MeshBasicMaterial({
          color: GOLD,
          transparent: true,
          opacity,
          depthWrite: false,
        });
        disposables.push(geo, mat);
        const tube = new THREE.Mesh(geo, mat);
        tube.renderOrder = 1;
        const glowGeo = new THREE.TubeGeometry(curve, 120, 0.011, 4, true);
        const glowMat = new THREE.MeshBasicMaterial({
          color: GOLD_SOFT,
          transparent: true,
          opacity: opacity * 0.22,
          depthWrite: false,
        });
        disposables.push(glowGeo, glowMat);
        const glowMesh = new THREE.Mesh(glowGeo, glowMat);
        glowMesh.renderOrder = 1;
        const holder = new THREE.Group();
        holder.rotation.set(rx, 0, rz);
        holder.add(tube, glowMesh);
        orbitGroup.add(holder);
        return { holder, radius, squash, mat, glowMat, base: opacity };
      };

      const orbitA = makeOrbit(1.26, 0.33, 0.3, 0.16, 0.4);
      const orbitB = makeOrbit(1.52, 0.22, -0.22, -0.28, 0.26);

      const dotGeo = new THREE.SphereGeometry(0.014, 12, 10);
      const dotMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#e8c069'),
        transparent: true,
        opacity: 0.95,
      });
      disposables.push(dotGeo, dotMat);
      const cruise = new THREE.Mesh(dotGeo, dotMat);
      cruise.renderOrder = 1;
      orbitA.holder.add(cruise);

      const dotGlowMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color('#e8c069'),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      });
      disposables.push(dotGlowMat);
      const dotGlow = new THREE.Sprite(dotGlowMat);
      dotGlow.scale.set(0.16, 0.16, 1);
      cruise.add(dotGlow);

      // 巡游金点拖尾：3 个渐隐光点沿轨道跟随
      const trailCfg = [
        { lag: 0.1, scale: 0.115, op: 0.4 },
        { lag: 0.2, scale: 0.088, op: 0.24 },
        { lag: 0.31, scale: 0.064, op: 0.12 },
      ];
      const trails: { mat: THREE.SpriteMaterial; sp: THREE.Sprite; lag: number }[] = [];
      trailCfg.forEach((c) => {
        const m = new THREE.SpriteMaterial({
          map: glowTex,
          color: new THREE.Color('#e8c069'),
          transparent: true,
          opacity: c.op,
          depthWrite: false,
        });
        disposables.push(m);
        const sp = new THREE.Sprite(m);
        sp.scale.set(c.scale, c.scale, 1);
        orbitA.holder.add(sp);
        trails.push({ mat: m, sp, lag: c.lag });
      });

      let cruiseT = 0.6;
      const placeCruise = (base: number) => {
        cruise.position.set(Math.cos(base) * orbitA.radius, Math.sin(base) * orbitA.radius * orbitA.squash, 0);
        trails.forEach((tr) => {
          const a = base - tr.lag;
          tr.sp.position.set(Math.cos(a) * orbitA.radius, Math.sin(a) * orbitA.radius * orbitA.squash, 0);
        });
      };
      placeCruise(cruiseT);

      // 尘埃：60 粒，分远近两层，整体缓慢旋转
      const makeDust = (
        count: number,
        seed: number,
        rMin: number,
        rMax: number,
        size: number,
        opacity: number,
      ) => {
        const rnd = mulberry32(seed);
        const pos = new Float32Array(count * 3);
        const theta: number[] = [];
        const polar: number[] = [];
        const radius: number[] = [];
        const speed: number[] = [];
        for (let i = 0; i < count; i++) {
          const r = rMin + rnd() * (rMax - rMin);
          const p = 0.55 + rnd() * 2.05;
          const th = rnd() * Math.PI * 2;
          radius.push(r);
          polar.push(p);
          theta.push(th);
          speed.push(0.02 + rnd() * 0.05);
          pos[i * 3] = r * Math.sin(p) * Math.cos(th);
          pos[i * 3 + 1] = r * Math.cos(p);
          pos[i * 3 + 2] = r * Math.sin(p) * Math.sin(th);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({
          color: new THREE.Color('#8d6c2f'),
          size,
          sizeAttenuation: true,
          map: glowTex,
          transparent: true,
          opacity,
          depthWrite: false,
        });
        disposables.push(geo, mat);
        const points = new THREE.Points(geo, mat);
        points.renderOrder = 1;
        group.add(points);
        return { points, geo, mat, count, theta, polar, radius, speed, baseOpacity: opacity };
      };
      const dustNear = makeDust(30, 88123, 1.2, 1.44, 0.03, 0.58);
      const dustFar = makeDust(30, 44107, 1.48, 1.86, 0.022, 0.4);

      // 文明节点（呼吸脉冲相位 + 过渡插值状态）
      interface NodeRec {
        core: THREE.Mesh;
        halo: THREE.Mesh;
        pos: THREE.Vector3;
        coreMat: THREE.MeshBasicMaterial;
        haloMat: THREE.MeshBasicMaterial;
        tCore: number;
        tHalo: number;
        cCore: number;
        cHalo: number;
        tCoreS: number;
        tHaloS: number;
        cCoreS: number;
        cHaloS: number;
        pulse: number;
        phase: number;
      }
      const nodeMap = new Map<string, NodeRec>();
      const pickables: THREE.Object3D[] = [];
      const coreGeo = new THREE.SphereGeometry(0.026, 18, 14);
      const haloGeo = new THREE.SphereGeometry(0.058, 14, 10);
      disposables.push(coreGeo, haloGeo);

      atlasRef.current.civs.forEach((civ, idx) => {
        const { lon, lat } = lonLatOf(civ);
        // 球心抬到 R + 核心半径：核心球底与球面外切，不埋进球体也不浮空
        const pos = toVec(lon, lat, R + 0.026);
        const color = new THREE.Color(civ.color || '#b5322b');

        const coreMat = new THREE.MeshBasicMaterial({
          color: color.clone(),
          transparent: true,
          opacity: 0,
          depthWrite: true,
        });
        const haloMat = new THREE.MeshBasicMaterial({
          color: color.clone(),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: true,
        });
        disposables.push(coreMat, haloMat);

        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.copy(pos);
        core.userData.civId = civ.id;
        core.renderOrder = 10;

        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.copy(pos);
        halo.userData.civId = civ.id;
        halo.renderOrder = 5;

        group.add(core, halo);
        nodeMap.set(civ.id, {
          core,
          halo,
          pos,
          coreMat,
          haloMat,
          tCore: 1,
          tHalo: 0.13,
          cCore: 0,
          cHalo: 0,
          tCoreS: 1,
          tHaloS: 1,
          cCoreS: 1,
          cHaloS: 1,
          pulse: 1.125,
          phase: (idx * 0.71) % (Math.PI * 2),
        });
        pickables.push(core, halo);
      });

      // 关系弧线（芯线 + 更宽更淡的光晕层 + 加粗层）；支持 drawRange 生长与沿曲线的流光亮点
      interface LinkRec {
        coreMat: THREE.Material;
        glowMat: THREE.Material;
        thickMat: THREE.Material | null;
        thickMesh: THREE.Mesh | null;
        geos: THREE.BufferGeometry[];
        curve: THREE.QuadraticBezierCurve3;
        from: string;
        to: string;
        baseCore: number;
        baseGlow: number;
        glowBoost: number;
        targetCore: number;
        targetGlow: number;
        targetThick: number;
        curCore: number;
        curGlow: number;
        curThick: number;
        grow: number;
        growT: number;
        flows: { sp: THREE.Sprite; mat: THREE.SpriteMaterial; off: number }[];
        flowTarget: number;
        flowCur: number;
      }
      const linkRecs: LinkRec[] = [];
      const atlasData = atlasRef.current;

      atlasData.links.forEach((edge) => {
        const a = nodeMap.get(edge.from);
        const b = nodeMap.get(edge.to);
        if (!a || !b) return;
        const style = atlasData.linkTypes[edge.type];
        const color = new THREE.Color((style && style.color) || '#8a8377');

        const va = a.pos.clone().normalize().multiplyScalar(R + 0.022);
        const vb = b.pos.clone().normalize().multiplyScalar(R + 0.022);

        const mid = va.clone().add(vb);
        if (mid.lengthSq() < 1e-6) {
          mid.copy(va).cross(new THREE.Vector3(0, 1, 0));
          if (mid.lengthSq() < 1e-6) mid.copy(va).cross(new THREE.Vector3(1, 0, 0));
        }
        mid.normalize().multiplyScalar(R * 1.25);

        const curve = new THREE.QuadraticBezierCurve3(va, mid, vb);
        const dashed = !!(style && style.dash);
        const pts = curve.getPoints(72);

        let coreMat: THREE.Material;
        let glowMat: THREE.Material;
        let thickMat: THREE.Material | null = null;
        let thickMesh: THREE.Mesh | null = null;
        const geos: THREE.BufferGeometry[] = [];

        if (dashed) {
          const coreGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const dash = parseDash(style && style.dash);
          coreMat = new THREE.LineDashedMaterial({
            color,
            dashSize: dash.d,
            gapSize: dash.g,
            transparent: true,
            opacity: 0.85,
          });
          disposables.push(coreGeo, coreMat);
          geos.push(coreGeo);
          const coreLine = new THREE.Line(coreGeo, coreMat);
          coreLine.computeLineDistances();
          coreLine.renderOrder = 7;
          group.add(coreLine);

          const glowGeo = new THREE.BufferGeometry().setFromPoints(pts);
          glowMat = new THREE.LineBasicMaterial({
            color: GOLD_SOFT,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          });
          disposables.push(glowGeo, glowMat);
          geos.push(glowGeo);
          const glowLine = new THREE.Line(glowGeo, glowMat);
          glowLine.renderOrder = 6;
          group.add(glowLine);
        } else {
          const coreGeo = new THREE.TubeGeometry(curve, 64, 0.0045, 6, false);
          coreMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 });
          disposables.push(coreGeo, coreMat);
          geos.push(coreGeo);
          const coreMesh = new THREE.Mesh(coreGeo, coreMat);
          coreMesh.renderOrder = 7;
          group.add(coreMesh);

          const glowGeo = new THREE.TubeGeometry(curve, 40, 0.0135, 5, false);
          glowMat = new THREE.MeshBasicMaterial({
            color: GOLD,
            transparent: true,
            opacity: 0.07,
            depthWrite: false,
          });
          disposables.push(glowGeo, glowMat);
          geos.push(glowGeo);
          const glowMesh = new THREE.Mesh(glowGeo, glowMat);
          glowMesh.renderOrder = 6;
          group.add(glowMesh);

          const thickGeo = new THREE.TubeGeometry(curve, 64, 0.0085, 6, false);
          thickMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
          disposables.push(thickGeo, thickMat);
          geos.push(thickGeo);
          thickMesh = new THREE.Mesh(thickGeo, thickMat);
          thickMesh.visible = false;
          thickMesh.renderOrder = 8;
          group.add(thickMesh);
        }

        // 实线流光：1–2 个亮点沿 QuadraticBezierCurve3 匀速循环（3s）
        const flows: { sp: THREE.Sprite; mat: THREE.SpriteMaterial; off: number }[] = [];
        if (!dashed) {
          for (let f = 0; f < 2; f++) {
            const fm = new THREE.SpriteMaterial({
              map: glowTex,
              color: color.clone(),
              transparent: true,
              opacity: 0,
              depthWrite: false,
            });
            disposables.push(fm);
            const sp = new THREE.Sprite(fm);
            sp.scale.set(0.072, 0.072, 1);
            sp.position.copy(curve.getPoint(f === 0 ? 0.5 : 0));
            sp.renderOrder = 9;
            group.add(sp);
            flows.push({ sp, mat: fm, off: f === 0 ? 0 : 0.5 });
          }
        }

        linkRecs.push({
          coreMat,
          glowMat,
          thickMat,
          thickMesh,
          geos,
          curve,
          from: edge.from,
          to: edge.to,
          baseCore: dashed ? 0.85 : 0.8,
          baseGlow: dashed ? 0.12 : 0.07,
          glowBoost: dashed ? 3 : 4.2,
          targetCore: dashed ? 0.85 : 0.8,
          targetGlow: dashed ? 0.16 : 0.07,
          targetThick: 0,
          curCore: 0,
          curGlow: 0,
          curThick: 0,
          grow: 1,
          growT: 0,
          flows,
          flowTarget: 0,
          flowCur: 0,
        });
      });

      // 选中高亮环（细环 + 呼吸光晕环）
      const ringGeo = new THREE.TorusGeometry(0.062, 0.0075, 8, 40);
      const ringMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#b5322b'),
        transparent: true,
        opacity: 0.95,
      });
      disposables.push(ringGeo, ringMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.visible = false;
      ring.renderOrder = 11;
      group.add(ring);

      const ringGlowGeo = new THREE.TorusGeometry(0.062, 0.021, 8, 40);
      const ringGlowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#d9b169'),
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      disposables.push(ringGlowGeo, ringGlowMat);
      const ringGlow = new THREE.Mesh(ringGlowGeo, ringGlowMat);
      ringGlow.visible = false;
      ringGlow.renderOrder = 11;
      group.add(ringGlow);

      // 选中双环：外圈细金环 + 扩散光圈
      const ring2Geo = new THREE.TorusGeometry(0.084, 0.0032, 8, 44);
      const ring2Mat = new THREE.MeshBasicMaterial({
        color: GOLD,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      disposables.push(ring2Geo, ring2Mat);
      const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
      ring2.visible = false;
      ring2.renderOrder = 11;
      group.add(ring2);

      const rippleGeo = new THREE.TorusGeometry(0.072, 0.004, 8, 44);
      const rippleMat = new THREE.MeshBasicMaterial({
        color: GOLD_SOFT,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      disposables.push(rippleGeo, rippleMat);
      const ripple = new THREE.Mesh(rippleGeo, rippleMat);
      ripple.visible = false;
      ripple.renderOrder = 11;
      group.add(ripple);

      /* ---------------- 交互状态 ---------------- */
      let yaw = -0.7;
      let pitch = 0.22;
      let currentId: string | null = null;
      let highlight: Set<string> | null = null;

      const mq = (() => {
        try {
          return window.matchMedia('(prefers-reduced-motion: reduce)');
        } catch {
          return null;
        }
      })();
      const readMotionOff = () => {
        const reduced = !!(mq && mq.matches);
        const fxOff = document.documentElement.dataset.fx === 'off';
        return reduced || fxOff;
      };
      let motionOff = readMotionOff();
      let autoRotate = !motionOff;
      let introT = motionOff ? INTRO_DUR : 0;
      let introK = motionOff ? 1 : 0;
      let lastIntroK = -1;
      let lastPush = -1;
      let dirty = true;

      let focusAnim: {
        y0: number;
        p0: number;
        dy: number;
        dp: number;
        t: number;
        dur: number;
      } | null = null;
      let pushAmt = 0;

      /** 弧线生长：按 drawRange 从源点铺到目标点 */
      const setRanges = (rec: LinkRec) => {
        const k = rec.grow;
        rec.geos.forEach((g) => {
          const idx = g.index;
          const total = idx ? idx.count : g.getAttribute('position').count;
          if (k >= 0.999) {
            g.setDrawRange(0, total);
          } else if (idx) {
            g.setDrawRange(0, Math.floor((k * total) / 3) * 3);
          } else {
            g.setDrawRange(0, Math.floor(k * total));
          }
        });
      };

      /** 把当前状态（过渡插值后的 opacity / scale / 生长）写入 three 对象 */
      const applyState = () => {
        nodeMap.forEach((n) => {
          n.coreMat.opacity = n.cCore * introK;
          n.haloMat.opacity = n.cHalo * introK;
          n.core.scale.setScalar(n.cCoreS);
          n.halo.scale.setScalar(n.cHaloS * n.pulse);
        });
        linkRecs.forEach((rec) => {
          rec.coreMat.opacity = Math.min(1, rec.curCore * introK);
          rec.glowMat.opacity = rec.curGlow * introK;
          if (rec.thickMat && rec.thickMesh) {
            rec.thickMat.opacity = rec.curThick * introK;
            rec.thickMesh.visible = rec.curThick > 0.01 && rec.grow > 0.001;
          }
          rec.flows.forEach((f) => {
            f.mat.opacity = rec.flowCur * rec.grow * introK;
            f.sp.visible = f.mat.opacity > 0.005;
          });
        });
        auraMat.opacity = 0.5 * introK;
        shellMat.opacity = 0.06 * introK;
        orbitA.mat.opacity = orbitA.base * introK;
        orbitA.glowMat.opacity = orbitA.base * 0.22 * introK;
        orbitB.mat.opacity = orbitB.base * introK;
        orbitB.glowMat.opacity = orbitB.base * 0.22 * introK;
        dustNear.mat.opacity = dustNear.baseOpacity * introK;
        dustFar.mat.opacity = dustFar.baseOpacity * introK;
        if (ring.visible) ring2Mat.opacity = 0.5 * introK;
      };

      /** 计算节点 / 关系线的目标态；snap 或关闭动效时立即到位 */
      const refreshLooks = (snap: boolean) => {
        const instant = snap || motionOff;
        nodeMap.forEach((n, cid) => {
          const on = cid === currentId;
          const inFilter = highlight ? highlight.has(cid) : true;
          const dim = !inFilter && (currentId !== null || highlight !== null);
          n.tCore = on ? 1 : dim ? 0.25 : 1;
          n.tHalo = on ? 0.34 : dim ? 0.05 : 0.13;
          n.tCoreS = on ? 1.7 : 1;
          n.tHaloS = on ? 1.5 : 1;
          if (instant) {
            n.cCore = n.tCore;
            n.cHalo = n.tHalo;
            n.cCoreS = n.tCoreS;
            n.cHaloS = n.tHaloS;
          }
        });
        linkRecs.forEach((rec) => {
          let k = 1;
          if (highlight) {
            const a = highlight.has(rec.from);
            const b = highlight.has(rec.to);
            k = a && b ? 1 : a || b ? 0.34 : 0.1;
          }
          let sel = 1;
          let linked = false;
          if (currentId) {
            linked = rec.from === currentId || rec.to === currentId;
            sel = linked ? 1.25 : 0.12;
          }
          rec.targetCore = rec.baseCore * k * sel;
          rec.targetGlow = rec.baseGlow * k * (currentId ? (linked ? rec.glowBoost : 0.5) : 1);
          rec.targetThick = linked ? 0.95 : 0;
          rec.flowTarget = linked ? 0.95 : 0.42 * k;
          if (instant) {
            rec.curCore = rec.targetCore;
            rec.curGlow = rec.targetGlow;
            rec.curThick = rec.targetThick;
            rec.flowCur = rec.flowTarget;
          }
        });
      };

      /** 每帧向目标插值（约 250ms 收敛），返回是否仍在变化 */
      const stepTransitions = (dt: number): boolean => {
        const k = 1 - Math.exp((-4.6 * dt) / LOOK_TRANS);
        let moved = false;
        const ease = (cur: number, tgt: number): number => {
          if (cur === tgt) return tgt;
          moved = true;
          if (Math.abs(tgt - cur) < 0.002) return tgt;
          return cur + (tgt - cur) * k;
        };
        nodeMap.forEach((n) => {
          n.cCore = ease(n.cCore, n.tCore);
          n.cHalo = ease(n.cHalo, n.tHalo);
          n.cCoreS = ease(n.cCoreS, n.tCoreS);
          n.cHaloS = ease(n.cHaloS, n.tHaloS);
        });
        linkRecs.forEach((rec) => {
          rec.curCore = ease(rec.curCore, rec.targetCore);
          rec.curGlow = ease(rec.curGlow, rec.targetGlow);
          rec.curThick = ease(rec.curThick, rec.targetThick);
          rec.flowCur = ease(rec.flowCur, rec.flowTarget);
        });
        return moved;
      };

      const startFocus = (id: string) => {
        const n = nodeMap.get(id);
        if (!n) return;
        const t = n.pos.clone().normalize();
        // 旋转顺序是 YXZ：先绕 Y 转 yaw、再绕 X 转 pitch，
        // 所以应把目标转到 (0, y, z) 平面：yaw = atan2(-x, hypot(y, z))，pitch = atan2(y, z)
        const sp = Math.hypot(t.y, t.z);
        const targetYaw = Math.atan2(-t.x, sp);
        const targetPitch = clamp(Math.atan2(t.y, t.z), -PITCH_LIMIT, PITCH_LIMIT);
        if (motionOff) {
          yaw = targetYaw;
          pitch = targetPitch;
          focusAnim = null;
          pushAmt = 0;
          camera.position.set(0, 0, camDist);
          dirty = true;
          return;
        }
        focusAnim = {
          y0: yaw,
          p0: pitch,
          dy: shortestAngle(targetYaw - yaw),
          dp: targetPitch - pitch,
          t: 0,
          dur: FOCUS_DUR,
        };
      };

      const select = (id: string | null) => {
        currentId = id;
        // 选中的关系线从源点重新生长；其余直接满幅
        linkRecs.forEach((rec) => {
          const linkedNow = !!id && (rec.from === id || rec.to === id);
          if (linkedNow && !motionOff) {
            rec.grow = 0;
            rec.growT = 0;
          } else {
            rec.grow = 1;
            rec.growT = GROW_DUR;
          }
          setRanges(rec);
        });
        refreshLooks(false);
        applyState();
        if (id) {
          const n = nodeMap.get(id);
          if (n) {
            const normal = n.pos.clone().normalize();
            ring.position.copy(normal).multiplyScalar(R + 0.045);
            ringGlow.position.copy(ring.position);
            ring2.position.copy(ring.position);
            ripple.position.copy(ring.position);
            ring.quaternion.setFromUnitVectors(Z_AXIS, normal);
            ringGlow.quaternion.copy(ring.quaternion);
            ring2.quaternion.copy(ring.quaternion);
            ripple.quaternion.copy(ring.quaternion);
            ring.visible = true;
            ringGlow.visible = true;
            ring2.visible = true;
            ripple.visible = !motionOff;
            ripple.scale.setScalar(1);
            rippleMat.opacity = 0;
            startFocus(id);
          }
        } else {
          ring.visible = false;
          ringGlow.visible = false;
          ring2.visible = false;
          ripple.visible = false;
          pushAmt = 0;
        }
        dirty = true;
      };

      const setFilter = (ids: Set<string> | null) => {
        highlight = ids;
        refreshLooks(false);
        applyState();
        dirty = true;
      };

      sceneRef.current = { select, setFilter };
      refreshLooks(true);
      applyState();

      /* ---------------- 指针 / 滚轮 ---------------- */
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const pointers = new Map<number, { x: number; y: number }>();
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let dragPointer = -1;
      let pinchStart = 0;
      let pinchCam = camDist;

      const onPointerDown = (e: PointerEvent) => {
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) {
          dragging = true;
          moved = false;
          startX = e.clientX;
          startY = e.clientY;
          dragPointer = e.pointerId;
          focusAnim = null;
        } else if (pointers.size === 2) {
          const pts = [...pointers.values()];
          pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          pinchCam = camDist;
          dragging = false;
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (pointers.has(e.pointerId)) {
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        if (pointers.size >= 2) {
          const pts = [...pointers.values()];
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (pinchStart > 4 && d > 4) {
            camDist = clamp(pinchCam * (pinchStart / d), MIN_DIST, MAX_DIST);
            camera.position.set(0, 0, camDist);
            dirty = true;
          }
          return;
        }

        if (dragging && e.pointerId === dragPointer) {
          const dx = e.clientX - startX;
          const dy = e.clientY - startY;
          if (!moved && Math.hypot(dx, dy) > 6) {
            moved = true;
            autoRotate = false;
          }
          if (moved) {
            yaw += dx * 0.006;
            // 手指向下拖 → 地球表面向下走（与移动端拖拽直觉一致）
            pitch = clamp(pitch - dy * 0.006, -PITCH_LIMIT, PITCH_LIMIT);
            startX = e.clientX;
            startY = e.clientY;
            dirty = true;
          }
          return;
        }

        // hover：命中节点时光标变 pointer
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        ndc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(pickables, false);
        canvas.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      };

      const endPointer = (e: PointerEvent, cancelled: boolean) => {
        const had = pointers.has(e.pointerId);
        pointers.delete(e.pointerId);
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        if (!had) return;

        if (pointers.size === 1) {
          const entry = [...pointers.entries()][0];
          dragPointer = entry[0];
          startX = entry[1].x;
          startY = entry[1].y;
          moved = true;
          dragging = true;
          return;
        }
        if (pointers.size > 0) return;

        if (dragging && !moved && !cancelled) {
          const rect = canvas.getBoundingClientRect();
          ndc.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          );
          raycaster.setFromCamera(ndc, camera);
          const hits = raycaster.intersectObjects(pickables, false);
          if (hits.length > 0) {
            const id = hits[0].object.userData.civId as string;
            select(id);
            selectRef.current(id);
          } else {
            select(null);
            selectRef.current(null);
          }
        }
        dragging = false;
        dragPointer = -1;
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const f = e.deltaY < 0 ? 0.88 : 1 / 0.88;
        camDist = clamp(camDist * f, MIN_DIST, MAX_DIST);
        camera.position.set(0, 0, camDist);
        dirty = true;
      };

      const onUp = (e: Event) => endPointer(e as PointerEvent, false);
      const onCancel = (e: Event) => endPointer(e as PointerEvent, true);

      // WebGL 上下文丢失：切到同一套静态平面星图 fallback，避免白屏
      const onContextLost = (ev: Event) => {
        ev.preventDefault();
        if (disposed || contextLost) return;
        contextLost = true;
        cancelAnimationFrame(raf);
        if (canvas.parentNode === mount) mount.removeChild(canvas);
        setFallback(true);
      };

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('webglcontextlost', onContextLost);

      /* ---------------- 尺寸 / 可见性 ---------------- */
      const resize = () => {
        const w = mount.clientWidth || 1;
        const h = mount.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        dirty = true;
      };
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(resize);
        ro.observe(mount);
      }
      resize();

      let inView = true;
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver(
          (entries) => {
            inView = entries.some((en) => en.isIntersecting);
            if (inView) dirty = true;
          },
          { threshold: 0 },
        );
        io.observe(mount);
      }
      let hidden = document.hidden;
      const onVisibility = () => {
        hidden = document.hidden;
        if (!hidden) dirty = true;
      };
      document.addEventListener('visibilitychange', onVisibility);

      /* ---------------- 动效开关（prefers-reduced-motion / data-fx="off"） ---------------- */
      const applyMotionPref = () => {
        const off = readMotionOff();
        if (off === motionOff) return;
        motionOff = off;
        autoRotate = !off;
        if (off) {
          introT = INTRO_DUR;
          introK = 1;
          focusAnim = null;
          pushAmt = 0;
          camera.position.set(0, 0, camDist);
          const shade = shadeRef.current;
          if (shade) {
            lastPush = 0;
            shade.style.opacity = '0';
          }
          linkRecs.forEach((rec) => {
            rec.grow = 1;
            rec.growT = GROW_DUR;
            setRanges(rec);
          });
          ripple.visible = false;
          refreshLooks(true);
        }
        applyState();
        dirty = true;
      };
      let mqHandler: (() => void) | null = null;
      if (mq) {
        if (typeof mq.addEventListener === 'function') {
          mqHandler = () => applyMotionPref();
          mq.addEventListener('change', mqHandler);
        } else if (typeof (mq as unknown as { addListener?: (cb: () => void) => void }).addListener === 'function') {
          mqHandler = () => applyMotionPref();
          (mq as unknown as { addListener: (cb: () => void) => void }).addListener(mqHandler);
        }
      }
      const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => applyMotionPref()) : null;
      if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-fx'] });

      /* ---------------- 渲染循环 ---------------- */
      const clock = new THREE.Clock();
      const tmpVec = new THREE.Vector3();
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (disposed || contextLost || !inView || hidden) return;
        const dt = Math.min(clock.getDelta(), 0.1);
        const t = clock.elapsedTime;

        // 入场：略小 + 淡入，ease-out
        if (!motionOff && introT < INTRO_DUR) {
          introT = Math.min(INTRO_DUR, introT + dt);
          introK = easeOutCubic(introT / INTRO_DUR);
          dirty = true;
        } else if (motionOff) {
          introK = 1;
        }
        if (introK !== lastIntroK) {
          lastIntroK = introK;
          // 球体改为不透明（写深度遮挡后半球）后，入场淡入由画布 opacity 统一承担
          canvas.style.opacity = introK >= 0.999 ? '1' : Math.max(0.001, introK).toFixed(3);
          applyState();
          dirty = true;
        }

        group.rotation.set(pitch, yaw, 0);
        group.scale.setScalar(0.84 + 0.16 * introK);
        // 贴图已含完整经纬网：金线经纬壳与球面网对齐、不再反向自转，避免两套网格交错
        shell.rotation.y = 0;

        if (!motionOff) {
          // 筛选 / 选中：每帧向目标插值（250ms 收敛）
          if (stepTransitions(dt)) dirty = true;

          // 弧线生长：选中文明时 drawRange 0→1（600ms）
          linkRecs.forEach((rec) => {
            if (rec.grow < 1) {
              rec.growT += dt;
              const g = easeOutCubic(clamp(rec.growT / GROW_DUR, 0, 1));
              rec.grow = g >= 0.999 ? 1 : g;
              setRanges(rec);
              dirty = true;
            }
          });

          // 相机 / 球体朝向
          if (focusAnim) {
            focusAnim.t += dt;
            const p = clamp(focusAnim.t / focusAnim.dur, 0, 1);
            const k = easeOutCubic(p);
            yaw = focusAnim.y0 + focusAnim.dy * k;
            pitch = clamp(focusAnim.p0 + focusAnim.dp * k, -PITCH_LIMIT, PITCH_LIMIT);
            // 推进感：距离先拉远 6% 再回落，同步暗角加深
            const bump = p < 0.4 ? easeOutCubic(p / 0.4) : 1 - easeOutCubic((p - 0.4) / 0.6);
            pushAmt = bump;
            camera.position.set(0, 0, camDist * (1 + FOCUS_PUSH * bump));
            if (focusAnim.t >= focusAnim.dur) {
              yaw = focusAnim.y0 + focusAnim.dy;
              pitch = clamp(focusAnim.p0 + focusAnim.dp, -PITCH_LIMIT, PITCH_LIMIT);
              focusAnim = null;
              pushAmt = 0;
              camera.position.set(0, 0, camDist);
            }
            dirty = true;
          } else if (autoRotate && !currentId) {
            // 有选中节点时暂停自转，让它停在正面
            yaw += dt * 0.075;
            dirty = true;
          }

          // 推进时的暗角加深（只改 opacity）
          const shade = shadeRef.current;
          if (shade) {
            const target = 0.6 * pushAmt;
            if (Math.abs(target - lastPush) > 0.004) {
              lastPush = target;
              shade.style.opacity = target.toFixed(3);
            }
          }

          // 巡游金点 + 3 点渐隐拖尾
          cruiseT += dt * 0.14;
          placeCruise(cruiseT);
          dotGlowMat.opacity = 0.55 + Math.sin(t * 2.2) * 0.16;

          // 星尘：60 粒分远近两层，各自漂移并整体缓慢反向旋转
          const drift = (layer: ReturnType<typeof makeDust>) => {
            const posAttr = layer.geo.getAttribute('position') as THREE.BufferAttribute;
            for (let i = 0; i < layer.count; i++) {
              layer.theta[i] += layer.speed[i] * dt;
              const breathe = Math.sin(t * 0.35 + i * 0.7) * 0.03;
              const r = layer.radius[i] + breathe;
              const p = layer.polar[i];
              posAttr.setXYZ(
                i,
                r * Math.sin(p) * Math.cos(layer.theta[i]),
                r * Math.cos(p),
                r * Math.sin(p) * Math.sin(layer.theta[i]),
              );
            }
            posAttr.needsUpdate = true;
          };
          drift(dustNear);
          drift(dustFar);
          dustNear.points.rotation.y -= dt * 0.012;
          dustFar.points.rotation.y += dt * 0.018;

          // 节点脉冲：halo 呼吸 scale 1→1.25，2.4s，相位错开
          nodeMap.forEach((n) => {
            n.pulse = 1.125 + 0.125 * Math.sin((t * Math.PI * 2) / PULSE_PERIOD + n.phase);
          });

          // 关系线流光：亮点沿曲线匀速 3s 循环
          const flowBase = (t / FLOW_PERIOD) % 1;
          linkRecs.forEach((rec) => {
            if (rec.flows.length === 0) return;
            rec.flows.forEach((f) => {
              const u = (flowBase + f.off) % 1;
              rec.curve.getPoint(u, tmpVec);
              f.sp.position.copy(tmpVec);
            });
          });

          // 选中节点：双环呼吸 + 光圈扩散
          if (ring.visible) {
            const s = 1 + Math.sin(t * 2.6) * 0.09;
            ring.scale.setScalar(s);
            const gs = 1.22 + Math.sin(t * 2.6) * 0.18;
            ringGlow.scale.setScalar(gs);
            ringGlowMat.opacity = (0.2 + Math.sin(t * 2.6) * 0.08) * introK;
            ring2.scale.setScalar(1 + Math.sin(t * 2.6 + 1.2) * 0.05);
            const rp = (t % 1.6) / 1.6;
            ripple.scale.setScalar(1 + easeOutCubic(rp) * 1.5);
            rippleMat.opacity = (1 - rp) * (1 - rp) * 0.55 * introK;
            ripple.visible = true;
          }

          applyState();
          renderer.render(scene, camera);
          dirty = false;
        } else if (dirty) {
          // 关闭动效：不跑循环动画，只呈现最终静态态
          applyState();
          renderer.render(scene, camera);
          dirty = false;
        }
      };
      raf = requestAnimationFrame(loop);

      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onCancel);
        canvas.removeEventListener('wheel', onWheel);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        document.removeEventListener('visibilitychange', onVisibility);
        const shadeEl = shadeRef.current;
        if (shadeEl) shadeEl.style.opacity = '0';
        canvas.style.opacity = '';
        if (mq && mqHandler) {
          if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', mqHandler);
          else if (typeof (mq as unknown as { removeListener?: (cb: () => void) => void }).removeListener === 'function') {
            (mq as unknown as { removeListener: (cb: () => void) => void }).removeListener(mqHandler);
          }
        }
        if (mo) mo.disconnect();
        if (ro) ro.disconnect();
        if (io) io.disconnect();
        disposables.forEach((d) => {
          try {
            d.dispose();
          } catch {
            /* ignore */
          }
        });
        if (rendererForCleanup) {
          rendererForCleanup.dispose();
          if (rendererForCleanup.domElement.parentNode === mount) {
            mount.removeChild(rendererForCleanup.domElement);
          }
        }
        sceneRef.current = null;
      };
    } catch {
      if (!disposed) setFallback(true);
      return undefined;
    }
  }, []);

  /* ---------------- 同步选中 / 筛选到 three ---------------- */
  useEffect(() => {
    sceneRef.current?.select(selectedId);
  }, [selectedId]);

  useEffect(() => {
    sceneRef.current?.setFilter(highlightedIds);
  }, [highlightedIds]);

  const changePeriod = (id: string) => {
    setPeriod(id);
    setSelectedId(null);
  };

  const selectedLesson = lessonNoOf(cardNode);

  return (
    <section className="globe-view" aria-label="文明关系球">
      <div className="globe-stage" ref={mountRef}>
        {fallback ? (
          <div className="globe-fallback">
            <svg
              className="globe-sky"
              viewBox="0 0 1000 500"
              preserveAspectRatio="xMidYMid slice"
              role="img"
              aria-label="文明关系平面星图"
            >
              <defs>
                <radialGradient id="globeSkyBg" cx="50%" cy="46%" r="64%">
                  <stop offset="0%" stopColor="#fbf6ea" />
                  <stop offset="68%" stopColor="#efe7d6" />
                  <stop offset="100%" stopColor="#d9cdb4" />
                </radialGradient>
                <pattern id="globeSkyGrid" width="83.333" height="83.333" patternUnits="userSpaceOnUse">
                  <path
                    d="M 83.333 0 L 0 0 0 83.333"
                    fill="none"
                    stroke="#8a7a5c"
                    strokeOpacity="0.16"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="1000" height="500" fill="url(#globeSkyBg)" />
              <rect width="1000" height="500" fill="url(#globeSkyGrid)" />
              <line x1="0" y1="250" x2="1000" y2="250" stroke="#b5322b" strokeOpacity="0.3" strokeWidth="1.4" />
              <g className="globe-sky-links" fill="none" strokeLinecap="round">
                {fallbackSky.map((p) => (
                  <path
                    key={p.key}
                    d={p.d}
                    stroke={p.color}
                    strokeWidth={p.width}
                    strokeDasharray={p.dash}
                    opacity="0.62"
                  />
                ))}
              </g>
              <g className="globe-sky-nodes">
                {atlas.civs.map((c) => (
                  <g key={c.id}>
                    <circle cx={c.x} cy={c.y} r="17" fill={c.color} opacity="0.15" />
                    <circle cx={c.x} cy={c.y} r="8.5" fill={c.color} stroke="#fbf6ea" strokeWidth="2" />
                    <text x={c.x} y={c.y - 14} textAnchor="middle" className="globe-sky-label">
                      {c.name}
                    </text>
                  </g>
                ))}
              </g>
            </svg>
            <div className="globe-fallback-panel">
              <p className="globe-fallback-title">
                当前浏览器未启用 3D 渲染（部分系统省电/极简模式会关闭 WebGL），可切到『文明图谱』查看同样的关系；刷新或换系统浏览器再试试。
              </p>
              {fallbackCivs.length > 0 ? (
                <div className="globe-fallback-list">
                  {fallbackCivs.map((c) => {
                    const no = lessonNoOf(c);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className="globe-btn globe-btn-ghost"
                        onClick={() => {
                          if (no !== null) onOpenLesson(no);
                        }}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="globe-fallback-note">暂时没有可跳转的课程。</p>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="globe-vignette" aria-hidden="true" />
            <div className="globe-pushshade" ref={shadeRef} aria-hidden="true" />
            <div className="globe-legend" role="list" aria-label="关系类型图例">
              {Object.entries(atlas.linkTypes).map(([key, st]) => (
                <span className="globe-legend-item" role="listitem" key={key}>
                  <i
                    className="globe-swatch"
                    style={
                      st.dash
                        ? {
                            backgroundImage:
                              'repeating-linear-gradient(90deg, ' + st.color + ' 0 6px, transparent 6px 11px)',
                          }
                        : { background: st.color }
                    }
                    aria-hidden="true"
                  />
                  {st.label}
                </span>
              ))}
            </div>
            {!selectedId && <div className="globe-hint">拖动旋转 · 滚轮缩放 · 点一个文明看关联</div>}
          </>
        )}
      </div>

      <div className="globe-filters">
        <span className="globe-filters-label">断代</span>
        <div className="globe-filters-track">
          <button
            type="button"
            className={'chip' + (period === 'all' ? ' is-seal' : '')}
            onClick={() => changePeriod('all')}
          >
            全部
          </button>
          {periodOptions.map((p) => (
            <button
              key={p.id}
              type="button"
              className={'chip' + (period === p.id ? ' is-gold' : '')}
              onClick={() => changePeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {cardNode ? (
        <div
          className={'globe-card globe-card-file' + (cardOut ? ' is-out' : '') + (cardFx ? ' has-fx' : '')}
          data-fx={cardFx ? cardFx.key : undefined}
          style={cardStyle}
        >
          <i className="globe-card-band" aria-hidden="true" />
          <div className="globe-card-head">
            <span className="globe-card-dot" style={{ background: cardNode.color }} aria-hidden="true" />
            <h3 className="globe-card-name">{cardNode.name}</h3>
            <span className="globe-card-no" aria-hidden="true">
              {'No. ' + (cardNo < 10 ? '0' + cardNo : String(cardNo))}
            </span>
            {selectedPeriod && (
              <span className="globe-card-period">
                {selectedPeriod.label} · {selectedPeriod.range}
              </span>
            )}
          </div>
          <p className="globe-card-desc">{cardNode.desc}</p>
          {selectedLinks.length > 0 && (
            <ul className="globe-card-links">
              {selectedLinks.map((e, i) => {
                const st = atlas.linkTypes[e.type];
                const isFrom = e.from === cardNode.id;
                const otherId = isFrom ? e.to : e.from;
                const other = atlas.civs.find((c) => c.id === otherId);
                return (
                  <li key={e.from + '-' + e.to + '-' + e.type + '-' + i}>
                    <i style={{ background: (st && st.color) || '#b5322b' }} aria-hidden="true" />
                    <span>
                      <b>{(st && st.label) || e.type}</b> · {isFrom ? '→' : '←'}{' '}
                      {other ? other.name : otherId} — {e.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {selectedLesson !== null && (
            <button type="button" className="globe-btn" onClick={() => onOpenLesson(selectedLesson)}>
              打开对应课程 →
            </button>
          )}
        </div>
      ) : (
        !fallback && (
          <div className="globe-card globe-card-empty">
            <p className="globe-card-desc">
              球面共 {atlas.civs.length} 个文明、{atlas.links.length} 条关系。点一个文明，看它与谁打过仗、做过买卖、又传去了什么技术。
            </p>
          </div>
        )
      )}
    </section>
  );
}
