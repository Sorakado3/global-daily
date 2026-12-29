import { useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';
import * as THREE from 'three';
import './orrery.css';

/* ============================================================
   浑天仪 / 历史星盘 —— 纯装饰性 Three.js 组件
   暗金 + 墨玉 + 旧纸；不联网、不加载任何外部资源
   ============================================================ */

const GOLD_A = '#d8b26a';
const GOLD_B = '#e8c987';
const GOLD_C = '#b78a45';
const GOLD_D = '#c8a35c';
const CINNABAR = '#c2453a';
const JADE_DARK = '#2f4a45';
const JADE_LIGHT = '#3a5f58';

/** 是否处于"停动效"状态：系统减弱动效 或 站点 data-fx="off" */
function motionDisabled(): boolean {
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fxOff =
    typeof document !== 'undefined' && document.documentElement.dataset.fx === 'off';
  return reduced || fxOff;
}

/** 确定性伪随机，保证每次挂载光点分布一致 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 球面上的一圈经纬线（XY 平面圆环） */
function makeCircle(radius: number, segments: number): THREE.BufferGeometry {
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radius, Math.sin(a) * radius, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return geo;
}

/** 程序化光点贴图 */
function makeDotTexture(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,242,214,1)');
    g.addColorStop(0.35, 'rgba(255,226,170,0.45)');
    g.addColorStop(1, 'rgba(255,226,170,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 程序化柔光晕（Sprite 用） */
function makeGlowTexture(): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(216,180,106,0.40)');
    g.addColorStop(0.34, 'rgba(190,146,84,0.16)');
    g.addColorStop(1, 'rgba(190,146,84,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 程序化环境贴图：暖金主光 + 冷青轮廓 + 暗底，保证金属有高级高光 */
function makeEnvTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#3a3326');
    base.addColorStop(0.52, '#16130f');
    base.addColorStop(1, '#0c0b0a');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    const warm = ctx.createRadialGradient(w * 0.28, h * 0.24, 0, w * 0.28, h * 0.24, h * 0.6);
    warm.addColorStop(0, 'rgba(255,216,146,1)');
    warm.addColorStop(0.28, 'rgba(198,150,84,0.48)');
    warm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, w, h);

    const cool = ctx.createRadialGradient(w * 0.78, h * 0.6, 0, w * 0.78, h * 0.6, h * 0.55);
    cool.addColorStop(0, 'rgba(132,196,186,0.72)');
    cool.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cool;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface RingHandle {
  /** 绕世界 Y 轴自转的组 */
  spin: THREE.Group;
  /** 固定倾角的组（子物件都在其中） */
  tilt: THREE.Group;
}

/**
 * 构建整个浑天仪场景。返回清理函数；初始化失败会抛出异常交给上层降级。
 */
function createOrrery(host: HTMLElement): () => void {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // 上下文创建失败会直接抛出，由上层切换到 CSS 静态替代
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'default',
  });
  const canvas = renderer.domElement;

  const disposeAll = () => {
    for (const d of disposables) {
      try {
        d.dispose();
      } catch {
        /* 忽略单个资源释放失败 */
      }
    }
    disposables.length = 0;
  };

  try {
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    host.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    camera.position.set(0, 0, 4.6);
    camera.lookAt(0, 0, 0);

    /* ---------------- 环境反射（程序化） ---------------- */
    const envTex = track(makeEnvTexture());
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = track(pmrem.fromEquirectangular(envTex));
    scene.environment = envRT.texture;
    pmrem.dispose();

    /* ---------------- 灯光：暖金主光 + 冷青轮廓 + 环境 ---------------- */
    scene.add(new THREE.AmbientLight(0x53756e, 0.55));
    const keyLight = new THREE.DirectionalLight(0xffd9a4, 2.3);
    keyLight.position.set(3.2, 4.2, 4.6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x74c4bb, 0.95);
    rimLight.position.set(-4.2, -1.4, -3.4);
    scene.add(rimLight);
    const fillLight = new THREE.PointLight(0xe8c987, 8, 14, 2);
    fillLight.position.set(-2.2, 1.7, 2.6);
    scene.add(fillLight);

    /* ---------------- 背景柔光晕 ---------------- */
    const glowTex = track(makeGlowTexture());
    const glowMat = track(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      }),
    );
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(4.4, 4.4, 1);
    glow.position.set(0, 0, -1.4);
    scene.add(glow);

    /* ---------------- 主体 ---------------- */
    const root = new THREE.Group();
    root.rotation.x = -0.18;
    scene.add(root);

    const tickGeo = track(new THREE.SphereGeometry(0.011, 8, 6));
    const tickMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe8c987,
        metalness: 0.9,
        roughness: 0.32,
        envMapIntensity: 1.1,
      }),
    );

    const makeRing = (opts: {
      radius: number;
      tube: number;
      color: string;
      rx: number;
      ry: number;
      rz: number;
      ticks?: number;
    }): RingHandle => {
      const spin = new THREE.Group();
      const tilt = new THREE.Group();
      tilt.rotation.set(opts.rx, opts.ry, opts.rz);
      spin.add(tilt);
      root.add(spin);

      const geo = track(new THREE.TorusGeometry(opts.radius, opts.tube, 14, 128));
      const mat = track(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(opts.color),
          metalness: 0.85,
          roughness: 0.35,
          envMapIntensity: 1.25,
        }),
      );
      tilt.add(new THREE.Mesh(geo, mat));

      const n = opts.ticks ?? 12;
      const beads = new THREE.InstancedMesh(tickGeo, tickMat, n);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * opts.radius, Math.sin(a) * opts.radius, 0);
        dummy.rotation.set(0, 0, a);
        dummy.updateMatrix();
        beads.setMatrixAt(i, dummy.matrix);
      }
      beads.instanceMatrix.needsUpdate = true;
      tilt.add(beads);

      return { spin, tilt };
    };

    // 黄道环 / 子午环 / 赤道环 / 内环，四种倾角交错
    const ecliptic = makeRing({ radius: 1.02, tube: 0.016, color: GOLD_A, rx: 0.41, ry: 0, rz: 0 });
    const meridian = makeRing({ radius: 0.94, tube: 0.014, color: GOLD_B, rx: 0.18, ry: Math.PI / 2, rz: 0 });
    const equator = makeRing({
      radius: 0.86,
      tube: 0.015,
      color: GOLD_C,
      rx: Math.PI / 2 - 0.22,
      ry: 0,
      rz: 0,
    });
    const inner = makeRing({ radius: 0.66, tube: 0.01, color: GOLD_D, rx: 0.3, ry: 0.6, rz: 0.5 });

    /* ---------------- 赤道环上的时代金珠，其中一颗为朱红"今天" ---------------- */
    const beadGeo = track(new THREE.SphereGeometry(0.026, 16, 12));
    const beadGeoRed = track(new THREE.SphereGeometry(0.036, 18, 14));
    const beadMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe8c987,
        metalness: 0.95,
        roughness: 0.22,
        envMapIntensity: 1.4,
        emissive: 0x2b1f08,
        emissiveIntensity: 0.6,
      }),
    );
    const redMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(CINNABAR),
        metalness: 0.55,
        roughness: 0.3,
        envMapIntensity: 1.0,
        emissive: 0x52130e,
        emissiveIntensity: 1.1,
      }),
    );
    const BEAD_COUNT = 10;
    for (let i = 0; i < BEAD_COUNT; i++) {
      const a = (i / BEAD_COUNT) * Math.PI * 2 + 0.12;
      const isNow = i === 3;
      const bead = new THREE.Mesh(isNow ? beadGeoRed : beadGeo, isNow ? redMat : beadMat);
      bead.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0);
      equator.tilt.add(bead);
    }

    /* ---------------- 中心墨玉球 + 经纬线 + 若隐若现的光点 ---------------- */
    const coreGroup = new THREE.Group();
    root.add(coreGroup);

    const coreGeo = track(new THREE.SphereGeometry(0.34, 40, 28));
    const coreMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(JADE_DARK),
        roughness: 0.26,
        metalness: 0.08,
        transparent: true,
        opacity: 0.92,
        emissive: new THREE.Color(JADE_LIGHT),
        emissiveIntensity: 0.32,
        envMapIntensity: 0.85,
      }),
    );
    coreGroup.add(new THREE.Mesh(coreGeo, coreMat));

    const lineMat = track(
      new THREE.LineBasicMaterial({ color: 0xd8b26a, transparent: true, opacity: 0.26 }),
    );
    const R0 = 0.345;
    for (let k = 0; k < 4; k++) {
      const lat = (k - 1.5) * (Math.PI / 7);
      const geo = track(makeCircle(R0 * Math.cos(lat), 72));
      const loop = new THREE.LineLoop(geo, lineMat);
      loop.rotation.x = Math.PI / 2;
      loop.position.y = R0 * Math.sin(lat);
      coreGroup.add(loop);
    }
    for (let k = 0; k < 6; k++) {
      const geo = track(makeCircle(R0, 72));
      const loop = new THREE.LineLoop(geo, lineMat);
      loop.rotation.y = (k / 6) * Math.PI;
      coreGroup.add(loop);
    }

    const dotTex = track(makeDotTexture());
    const rand = mulberry32(20261228);
    const DOT_COUNT = 46;
    const positions = new Float32Array(DOT_COUNT * 3);
    for (let i = 0; i < DOT_COUNT; i++) {
      const u = rand() * 2 - 1;
      const th = rand() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const r = 0.345;
      positions[i * 3] = s * Math.cos(th) * r;
      positions[i * 3 + 1] = u * r;
      positions[i * 3 + 2] = s * Math.sin(th) * r;
    }
    const dotGeo = track(new THREE.BufferGeometry());
    dotGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dotMat = track(
      new THREE.PointsMaterial({
        map: dotTex,
        color: 0xf2dfb4,
        size: 0.055,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    coreGroup.add(new THREE.Points(dotGeo, dotMat));

    /* ---------------- 尺寸 / 观察者 / 动效开关 ---------------- */
    const resize = () => {
      const w = Math.max(1, Math.round(host.clientWidth || 200));
      const h = Math.max(1, Math.round(host.clientHeight || 200));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
    };
    resize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => resize());
      ro.observe(host);
    }
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = 0;
    let elapsed = 0;
    let running = false;
    let onScreen = true;
    let motion = !motionDisabled();

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      elapsed += dt;

      ecliptic.spin.rotation.y += 0.1 * dt;
      meridian.spin.rotation.y -= 0.07 * dt;
      equator.spin.rotation.y += 0.13 * dt;
      inner.spin.rotation.y -= 0.11 * dt;
      coreGroup.rotation.y += 0.05 * dt;

      root.rotation.z = Math.sin(elapsed * 0.18) * 0.07;
      root.position.y = Math.sin(elapsed * 0.42) * 0.035;
      glow.material.opacity = 0.78 + Math.sin(elapsed * 0.6) * 0.1;

      renderer.render(scene, camera);
    };

    const start = () => {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const sync = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (motion && onScreen && !hidden) {
        start();
      } else {
        stop();
        renderer.render(scene, camera);
      }
    };

    const applyMotion = () => {
      motion = !motionDisabled();
      sync();
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) onScreen = e.isIntersecting;
          sync();
        },
        { threshold: 0.01 },
      );
      io.observe(host);
    }

    const onVisibility = () => sync();
    document.addEventListener('visibilitychange', onVisibility);

    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(() => applyMotion());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-fx'] });
    }

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const onMq = () => applyMotion();
    if (mq) {
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onMq);
      else if (typeof (mq as unknown as { addListener?: unknown }).addListener === 'function') {
        (mq as unknown as { addListener: (cb: () => void) => void }).addListener(onMq);
      }
    }

    sync();

    return () => {
      stop();
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      if (mo) mo.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      if (mq) {
        if (typeof mq.removeEventListener === 'function') mq.removeEventListener('change', onMq);
        else if (typeof (mq as unknown as { removeListener?: unknown }).removeListener === 'function') {
          (mq as unknown as { removeListener: (cb: () => void) => void }).removeListener(onMq);
        }
      }
      disposeAll();
      renderer.dispose();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    };
  } catch (err) {
    disposeAll();
    try {
      renderer.dispose();
    } catch {
      /* ignore */
    }
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    throw err;
  }
}

/**
 * 浑天仪 · 纯装饰组件
 * @param className 追加到根节点的自定义类名
 */
export default function Orrery({ className }: { className?: string }): JSX.Element {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let dispose: (() => void) | null = null;
    try {
      dispose = createOrrery(host);
    } catch (err) {
      // WebGL 不可用：降级为 CSS 静态替代，绝不白屏
      console.warn('[orrery] WebGL 初始化失败，已降级为静态样式', err);
      setFailed(true);
    }
    return () => {
      if (dispose) dispose();
    };
  }, []);

  return (
    <div ref={hostRef} className={className ? `orrery ${className}` : 'orrery'} aria-hidden="true">
      {failed && (
        <div className="orrery-fallback">
          <span className="orrery-fallback-ring orrery-fallback-ring--outer" />
          <span className="orrery-fallback-ring orrery-fallback-ring--inner" />
          <span className="orrery-fallback-core" />
        </div>
      )}
    </div>
  );
}
