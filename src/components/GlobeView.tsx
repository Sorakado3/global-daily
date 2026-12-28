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

type CivNodeT = AtlasData['civs'][number];

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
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

      // 文明节点
      const nodeMap = new Map<string, { core: THREE.Mesh; halo: THREE.Mesh; pos: THREE.Vector3 }>();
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

      // 关系弧线
      interface LinkRec {
        mat: THREE.Material;
        from: string;
        to: string;
        base: number;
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

        if (dashed) {
          const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(80));
          const dash = parseDash(style && style.dash);
          const mat = new THREE.LineDashedMaterial({
            color,
            dashSize: dash.d,
            gapSize: dash.g,
            transparent: true,
            opacity: 0.85,
          });
          const line = new THREE.Line(geo, mat);
          line.computeLineDistances();
          group.add(line);
          disposables.push(geo, mat);
          linkRecs.push({ mat, from: edge.from, to: edge.to, base: 0.85 });
        } else {
          const geo = new THREE.TubeGeometry(curve, 80, 0.0045, 6, false);
          const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 });
          group.add(new THREE.Mesh(geo, mat));
          disposables.push(geo, mat);
          linkRecs.push({ mat, from: edge.from, to: edge.to, base: 0.8 });
        }
      });

      // 选中高亮环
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

      /* ---------------- 交互状态 ---------------- */
      let yaw = -0.7;
      let pitch = 0.22;
      let focusTarget: { yaw: number; pitch: number } | null = null;
      let currentId: string | null = null;
      let highlight: Set<string> | null = null;
      let reduced = false;
      try {
        reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      } catch {
        reduced = false;
      }
      let autoRotate = !reduced;

      const applyNodeLook = (id: string | null) => {
        nodeMap.forEach((n, cid) => {
          const on = cid === id;
          const dim = !!highlight && !highlight.has(cid);
          const coreMat = n.core.material as THREE.MeshBasicMaterial;
          const haloMat = n.halo.material as THREE.MeshBasicMaterial;
          coreMat.opacity = on ? 1 : dim ? 0.28 : 1;
          haloMat.opacity = on ? 0.22 : dim ? 0.05 : 0.14;
          n.core.scale.setScalar(on ? 1.75 : 1);
          n.halo.scale.setScalar(on ? 1.5 : 1);
        });
      };

      const select = (id: string | null) => {
        currentId = id;
        applyNodeLook(id);
        if (id) {
          const n = nodeMap.get(id);
          if (!n) return;
          const t = n.pos.clone().normalize();
          const sp = Math.hypot(t.x, t.z);
          const targetYaw = Math.atan2(-t.x, sp);
          const targetPitch = clamp(Math.atan2(t.y, t.z), -PITCH_LIMIT, PITCH_LIMIT);
          focusTarget = { yaw: targetYaw, pitch: targetPitch };
          const normal = n.pos.clone().normalize();
          ring.position.copy(normal).multiplyScalar(R + 0.035);
          ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
          ring.visible = true;
        } else {
          focusTarget = null;
          ring.visible = false;
        }
      };

      const setFilter = (ids: Set<string> | null) => {
        highlight = ids;
        applyNodeLook(currentId);
        linkRecs.forEach((rec) => {
          const a = !!ids && ids.has(rec.from);
          const b = !!ids && ids.has(rec.to);
          let k = 1;
          if (ids) {
            if (a && b) k = 1;
            else if (a || b) k = 0.34;
            else k = 0.1;
          }
          rec.mat.opacity = rec.base * k;
          rec.mat.transparent = true;
        });
      };

      sceneRef.current = { select, setFilter };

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
          focusTarget = null;
        } else if (pointers.size === 2) {
          const pts = [...pointers.values()];
          pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          pinchCam = camDist;
          dragging = false;
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointers.size >= 2) {
          const pts = [...pointers.values()];
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (pinchStart > 4 && d > 4) {
            camDist = clamp(pinchCam * (pinchStart / d), MIN_DIST, MAX_DIST);
            camera.position.set(0, 0, camDist);
          }
          return;
        }

        if (!dragging || e.pointerId !== dragPointer) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!moved && Math.hypot(dx, dy) > 6) {
          moved = true;
          autoRotate = false;
        }
        if (!moved) return;
        yaw += dx * 0.006;
        pitch = clamp(pitch + dy * 0.006, -PITCH_LIMIT, PITCH_LIMIT);
        startX = e.clientX;
        startY = e.clientY;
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
          },
          { threshold: 0 },
        );
        io.observe(mount);
      }
      let hidden = document.hidden;
      const onVisibility = () => {
        hidden = document.hidden;
      };
      document.addEventListener('visibilitychange', onVisibility);

      /* ---------------- 渲染循环 ---------------- */
      const clock = new THREE.Clock();
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (disposed || !inView || hidden) return;
        const dt = Math.min(clock.getDelta(), 0.1);

        if (focusTarget) {
          const dy = shortestAngle(focusTarget.yaw - yaw);
          const dp = focusTarget.pitch - pitch;
          yaw += dy * Math.min(1, dt * 4.5);
          pitch += dp * Math.min(1, dt * 4.5);
          if (Math.abs(dy) < 0.0015 && Math.abs(dp) < 0.0015) {
            yaw = focusTarget.yaw;
            pitch = focusTarget.pitch;
            focusTarget = null;
          }
        } else if (autoRotate) {
          yaw += dt * 0.075;
        }

        group.rotation.set(pitch, yaw, 0);

        if (ring.visible) {
          const s = 1 + Math.sin(clock.elapsedTime * 2.6) * 0.09;
          ring.scale.setScalar(s);
        }

        renderer.render(scene, camera);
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
              当前设备不支持 3D 渲染，可在地图集的『文明图谱』里查看同样的关系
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
