import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import '../globe-view.css';
import type { AtlasData, TimelineData } from '../lib/data';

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

/** 程序化宣纸贴图：纸底 + 墨晕 + 笔触 + 经纬线，不加载任何外部资源 */
function makePaperTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(20240118);

  if (ctx) {
    ctx.fillStyle = '#f2ecdf';
    ctx.fillRect(0, 0, w, h);

    const warm = ctx.createLinearGradient(0, 0, 0, h);
    warm.addColorStop(0, 'rgba(255,251,240,.55)');
    warm.addColorStop(0.5, 'rgba(237,229,212,.25)');
    warm.addColorStop(1, 'rgba(224,214,195,.5)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    // 淡墨晕染
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 30 + rnd() * 150;
      const rad = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.02 + rnd() * 0.05;
      rad.addColorStop(0, 'rgba(72,84,94,' + a.toFixed(3) + ')');
      rad.addColorStop(1, 'rgba(72,84,94,0)');
      ctx.fillStyle = rad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 水墨笔触
    ctx.lineCap = 'round';
    for (let i = 0; i < 28; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const len = 40 + rnd() * 170;
      const ang = rnd() * Math.PI * 2;
      const a = 0.03 + rnd() * 0.05;
      ctx.strokeStyle = 'rgba(44,40,34,' + a.toFixed(3) + ')';
      ctx.lineWidth = 1 + rnd() * 4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(ang) * len * 0.5 + (rnd() - 0.5) * 30,
        y + Math.sin(ang) * len * 0.5 + (rnd() - 0.5) * 30,
        x + Math.cos(ang) * len,
        y + Math.sin(ang) * len,
      );
      ctx.stroke();
    }

    // 经纬线
    ctx.strokeStyle = 'rgba(58,52,42,.16)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = ((lon + 180) / 360) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(150,40,32,.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    // 纸屑颗粒
    for (let i = 0; i < 4200; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const a = 0.02 + rnd() * 0.05;
      ctx.fillStyle = 'rgba(70,62,50,' + a.toFixed(3) + ')';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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

  const highlightedIds = useMemo(() => {
    if (period === 'all') return null;
    const set = new Set<string>();
    atlas.civs.forEach((c) => {
      if (c.period === period) set.add(c.id);
    });
    return set;
  }, [atlas.civs, period]);

  const selectedPeriod = useMemo(() => {
    if (!selected) return null;
    return periodOptions.find((p) => p.id === selected.period) ?? null;
  }, [selected, periodOptions]);

  const selectedLinks = useMemo(() => {
    if (!selected) return [];
    return atlas.links.filter((e) => e.from === selected.id || e.to === selected.id);
  }, [atlas.links, selected]);

  const fallbackCivs = useMemo(
    () => atlas.civs.filter((c) => lessonNoOf(c) !== null).slice(0, 8),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [atlas.civs, lessonNumbers],
  );

  /* ---------------- three.js 初始化（只跑一次） ---------------- */
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let disposed = false;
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
          'void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);' +
          'gl_FragColor = vec4(uColor, f * uStrength); }',
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
      });
      disposables.push(haloMat);
      const haloShell = new THREE.Mesh(new THREE.SphereGeometry(R * 1.075, 64, 40), haloMat);
      haloShell.renderOrder = 2;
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

      // 球体（宣纸）
      const tex = makePaperTexture();
      disposables.push(tex);
      const sphereGeo = new THREE.SphereGeometry(R, 72, 48);
      const sphereMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.96,
        metalness: 0,
        transparent: true,
        opacity: 0.97,
      });
      disposables.push(sphereGeo, sphereMat);
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      group.add(sphere);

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
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({
          color: GOLD,
          transparent: true,
          opacity,
          depthWrite: false,
        });
        disposables.push(geo, mat);
        const line = new THREE.LineLoop(geo, mat);
        const holder = new THREE.Group();
        holder.rotation.set(rx, 0, rz);
        holder.add(line);
        orbitGroup.add(holder);
        return { holder, radius, squash };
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

      // 尘埃
      const DUST = 30;
      const dustRnd = mulberry32(88123);
      const dustCount = DUST;
      const dustPos = new Float32Array(dustCount * 3);
      const dustTheta: number[] = [];
      const dustPolar: number[] = [];
      const dustRadius: number[] = [];
      const dustSpeed: number[] = [];
      for (let i = 0; i < dustCount; i++) {
        const r = 1.22 + dustRnd() * 0.38;
        const polar = 0.55 + dustRnd() * 2.05;
        const theta = dustRnd() * Math.PI * 2;
        dustRadius.push(r);
        dustPolar.push(polar);
        dustTheta.push(theta);
        dustSpeed.push(0.02 + dustRnd() * 0.05);
        dustPos[i * 3] = r * Math.sin(polar) * Math.cos(theta);
        dustPos[i * 3 + 1] = r * Math.cos(polar);
        dustPos[i * 3 + 2] = r * Math.sin(polar) * Math.sin(theta);
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      const dustMat = new THREE.PointsMaterial({
        color: new THREE.Color('#8d6c2f'),
        size: 0.026,
        sizeAttenuation: true,
        map: glowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      disposables.push(dustGeo, dustMat);
      const dust = new THREE.Points(dustGeo, dustMat);
      group.add(dust);

      // 文明节点
      const nodeMap = new Map<
        string,
        { core: THREE.Mesh; halo: THREE.Mesh; pos: THREE.Vector3 }
      >();
      const pickables: THREE.Object3D[] = [];
      const coreGeo = new THREE.SphereGeometry(0.026, 18, 14);
      const haloGeo = new THREE.SphereGeometry(0.058, 14, 10);
      disposables.push(coreGeo, haloGeo);

      atlasRef.current.civs.forEach((civ) => {
        const { lon, lat } = lonLatOf(civ);
        const pos = toVec(lon, lat, R + 0.02);
        const color = new THREE.Color(civ.color || '#b5322b');

        const coreMat = new THREE.MeshBasicMaterial({ color: color.clone(), transparent: true, opacity: 1 });
        const haloMat = new THREE.MeshBasicMaterial({
          color: color.clone(),
          transparent: true,
          opacity: 0.14,
          depthWrite: false,
        });
        disposables.push(coreMat, haloMat);

        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.copy(pos);
        core.userData.civId = civ.id;

        const halo = new THREE.Mesh(haloGeo, haloMat);
        halo.position.copy(pos);
        halo.userData.civId = civ.id;

        group.add(core, halo);
        nodeMap.set(civ.id, { core, halo, pos });
        pickables.push(core, halo);
      });

      // 关系弧线（芯线 + 更宽更淡的光晕层 + 加粗层）
      interface LinkRec {
        coreMat: THREE.Material;
        glowMat: THREE.Material;
        thickMat: THREE.Material | null;
        thickMesh: THREE.Mesh | null;
        from: string;
        to: string;
        baseCore: number;
        baseGlow: number;
        glowBoost: number;
        targetCore: number;
        targetGlow: number;
      }
      const linkRecs: LinkRec[] = [];
      const atlasData = atlasRef.current;

      atlasData.links.forEach((edge) => {
        const a = nodeMap.get(edge.from);
        const b = nodeMap.get(edge.to);
        if (!a || !b) return;
        const style = atlasData.linkTypes[edge.type];
        const color = new THREE.Color((style && style.color) || '#8a8377');

        const va = a.pos.clone().normalize().multiplyScalar(R + 0.014);
        const vb = b.pos.clone().normalize().multiplyScalar(R + 0.014);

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
          const coreLine = new THREE.Line(coreGeo, coreMat);
          coreLine.computeLineDistances();
          group.add(coreLine);

          const glowGeo = new THREE.BufferGeometry().setFromPoints(pts);
          glowMat = new THREE.LineBasicMaterial({
            color: GOLD_SOFT,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          });
          disposables.push(glowGeo, glowMat);
          group.add(new THREE.Line(glowGeo, glowMat));
        } else {
          const coreGeo = new THREE.TubeGeometry(curve, 64, 0.0045, 6, false);
          coreMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 });
          disposables.push(coreGeo, coreMat);
          group.add(new THREE.Mesh(coreGeo, coreMat));

          const glowGeo = new THREE.TubeGeometry(curve, 40, 0.0135, 5, false);
          glowMat = new THREE.MeshBasicMaterial({
            color: GOLD,
            transparent: true,
            opacity: 0.07,
            depthWrite: false,
          });
          disposables.push(glowGeo, glowMat);
          group.add(new THREE.Mesh(glowGeo, glowMat));

          const thickGeo = new THREE.TubeGeometry(curve, 64, 0.0085, 6, false);
          thickMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
          disposables.push(thickGeo, thickMat);
          thickMesh = new THREE.Mesh(thickGeo, thickMat);
          thickMesh.visible = false;
          group.add(thickMesh);
        }

        linkRecs.push({
          coreMat,
          glowMat,
          thickMat,
          thickMesh,
          from: edge.from,
          to: edge.to,
          baseCore: dashed ? 0.85 : 0.8,
          baseGlow: dashed ? 0.12 : 0.07,
          glowBoost: dashed ? 3 : 4.2,
          targetCore: dashed ? 0.85 : 0.8,
          targetGlow: dashed ? 0.16 : 0.07,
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
      group.add(ringGlow);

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
      let dirty = true;

      let focusAnim: {
        y0: number;
        p0: number;
        dy: number;
        dp: number;
        t: number;
        dur: number;
      } | null = null;

      const nodeTargets = new Map<string, { core: number; halo: number }>();

      const applyAllOpacities = () => {
        nodeMap.forEach((n, cid) => {
          const t = nodeTargets.get(cid);
          if (!t) return;
          (n.core.material as THREE.MeshBasicMaterial).opacity = t.core * introK;
          (n.halo.material as THREE.MeshBasicMaterial).opacity = t.halo * introK;
        });
        linkRecs.forEach((rec) => {
          rec.coreMat.opacity = Math.min(1, rec.targetCore * introK);
          rec.glowMat.opacity = rec.targetGlow * introK;
          if (rec.thickMat) rec.thickMat.opacity = 0.95 * introK;
        });
        sphereMat.opacity = 0.97 * introK;
        auraMat.opacity = 0.5 * introK;
      };

      const applyNodeLook = () => {
        nodeMap.forEach((n, cid) => {
          const on = cid === currentId;
          const inFilter = highlight ? highlight.has(cid) : true;
          const dim = !inFilter && (currentId !== null || highlight !== null);
          nodeTargets.set(cid, {
            core: on ? 1 : dim ? 0.25 : 1,
            halo: on ? 0.34 : dim ? 0.05 : 0.13,
          });
          n.core.scale.setScalar(on ? 1.75 : 1);
          n.halo.scale.setScalar(on ? 1.55 : 1);
        });
        applyAllOpacities();
      };

      const applyLinkLook = () => {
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
          if (rec.thickMesh) rec.thickMesh.visible = !!(currentId && linked);
        });
        applyAllOpacities();
      };

      const startFocus = (id: string) => {
        const n = nodeMap.get(id);
        if (!n) return;
        const t = n.pos.clone().normalize();
        const sp = Math.hypot(t.x, t.z);
        const targetYaw = Math.atan2(-t.x, sp);
        const targetPitch = clamp(Math.atan2(t.y, t.z), -PITCH_LIMIT, PITCH_LIMIT);
        if (motionOff) {
          yaw = targetYaw;
          pitch = targetPitch;
          focusAnim = null;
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
        applyNodeLook();
        applyLinkLook();
        if (id) {
          const n = nodeMap.get(id);
          if (!n) return;
          const normal = n.pos.clone().normalize();
          ring.position.copy(normal).multiplyScalar(R + 0.035);
          ringGlow.position.copy(ring.position);
          ring.quaternion.setFromUnitVectors(Z_AXIS, normal);
          ringGlow.quaternion.copy(ring.quaternion);
          ring.visible = true;
          ringGlow.visible = true;
          startFocus(id);
        } else {
          ring.visible = false;
          ringGlow.visible = false;
        }
        dirty = true;
      };

      const setFilter = (ids: Set<string> | null) => {
        highlight = ids;
        applyNodeLook();
        applyLinkLook();
        dirty = true;
      };

      sceneRef.current = { select, setFilter };
      applyNodeLook();
      applyLinkLook();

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
            pitch = clamp(pitch + dy * 0.006, -PITCH_LIMIT, PITCH_LIMIT);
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

      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onCancel);
      canvas.addEventListener('wheel', onWheel, { passive: false });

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
        }
        applyAllOpacities();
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
      let cruiseT = 0.6;
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (disposed || !inView || hidden) return;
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
          applyAllOpacities();
          dirty = true;
        }

        // 相机 / 球体朝向
        if (focusAnim) {
          focusAnim.t += dt;
          const k = easeOutCubic(focusAnim.t / focusAnim.dur);
          yaw = focusAnim.y0 + focusAnim.dy * k;
          pitch = clamp(focusAnim.p0 + focusAnim.dp * k, -PITCH_LIMIT, PITCH_LIMIT);
          if (focusAnim.t >= focusAnim.dur) {
            yaw = focusAnim.y0 + focusAnim.dy;
            pitch = clamp(focusAnim.p0 + focusAnim.dp, -PITCH_LIMIT, PITCH_LIMIT);
            focusAnim = null;
          }
          dirty = true;
        } else if (autoRotate && !motionOff && !currentId) {
          // 有选中节点时暂停自转，让它停在正面
          yaw += dt * 0.075;
          dirty = true;
        }

        group.rotation.set(pitch, yaw, 0);
        const scale = 0.84 + 0.16 * introK;
        group.scale.setScalar(scale);

        if (!motionOff) {
          // 巡游金点
          cruiseT += dt * 0.14;
          const cx = Math.cos(cruiseT) * orbitA.radius;
          const cy = Math.sin(cruiseT) * orbitA.radius * orbitA.squash;
          cruise.position.set(cx, cy, 0);
          dotGlowMat.opacity = 0.55 + Math.sin(t * 2.2) * 0.16;

          // 尘埃缓慢漂移
          const posAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
          for (let i = 0; i < dustCount; i++) {
            dustTheta[i] += dustSpeed[i] * dt;
            const breathe = Math.sin(t * 0.35 + i * 0.7) * 0.03;
            const r = dustRadius[i] + breathe;
            const p = dustPolar[i];
            posAttr.setXYZ(
              i,
              r * Math.sin(p) * Math.cos(dustTheta[i]),
              r * Math.cos(p),
              r * Math.sin(p) * Math.sin(dustTheta[i]),
            );
          }
          posAttr.needsUpdate = true;

          // 选中节点呼吸光环
          if (ring.visible) {
            const s = 1 + Math.sin(t * 2.6) * 0.09;
            ring.scale.setScalar(s);
            const gs = 1.22 + Math.sin(t * 2.6) * 0.18;
            ringGlow.scale.setScalar(gs);
            ringGlowMat.opacity = 0.2 + Math.sin(t * 2.6) * 0.08;
          }
          dirty = true;
        }

        if (!motionOff || dirty) {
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
        document.removeEventListener('visibilitychange', onVisibility);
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

  const selectedLesson = lessonNoOf(selected);

  return (
    <section className="globe-view" aria-label="文明关系球">
      <div className="globe-stage" ref={mountRef}>
        {fallback ? (
          <div className="globe-fallback">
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
                      {no !== null ? ' · 第 ' + no + ' 课' : ''}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="globe-fallback-note">暂时没有可跳转的课程。</p>
            )}
          </div>
        ) : (
          <>
            <div className="globe-vignette" aria-hidden="true" />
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

      {selected ? (
        <div className="globe-card pop-anim">
          <div className="globe-card-head">
            <span className="globe-card-dot" style={{ background: selected.color }} aria-hidden="true" />
            <h3 className="globe-card-name">{selected.name}</h3>
            {selectedPeriod && (
              <span className="globe-card-period">
                {selectedPeriod.label} · {selectedPeriod.range}
              </span>
            )}
          </div>
          <p className="globe-card-desc">{selected.desc}</p>
          {selectedLinks.length > 0 && (
            <ul className="globe-card-links">
              {selectedLinks.map((e, i) => {
                const st = atlas.linkTypes[e.type];
                const isFrom = e.from === selected.id;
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
              打开第 {selectedLesson} 课 →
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
