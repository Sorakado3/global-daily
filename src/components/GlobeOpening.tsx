import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { AtlasData } from '../lib/data';
import { makeGlobeTexture, pickGlobeTextureSize } from '../lib/globeTexture';
import './globe-opening.css';

export interface GlobeOpeningProps {
  /** 地图集数据（提供海岸线与地名，用于生成同一套纸本地球贴图） */
  atlas: AtlasData;
  /** 站点动效开关（App 的 effects）；false 或系统减少动效时不播镜头、直接结束 */
  effects?: boolean;
  /** 镜头播完 / 被跳过 / 动效关闭时调用一次；调用后组件自身立即卸载内容，不留遮罩 */
  onDone: () => void;
  /** 镜头时长（毫秒），默认 2600，自动夹在 2400–2800 之间 */
  durationMs?: number;
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

function motionOffNow(effects: boolean): boolean {
  if (!effects) return true;
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return document.documentElement.dataset.fx === 'off';
  } catch {
    return false;
  }
}

/**
 * 地球开场镜头：全屏约 2.4–2.6s，相机从远处推近 + 球体自转，结尾淡出。
 * - 点击任意处 / Esc / Enter / 空格 可立即跳过；
 * - 动效关闭或系统减少动效：不渲染遮罩、不启动 rAF，直接 onDone；
 * - 结束后返回 null（不保留任何透明层），并释放 WebGL 资源。
 */
export default function GlobeOpening({ atlas, effects = true, onDone, durationMs = 2600 }: GlobeOpeningProps) {
  const [alive, setAlive] = useState<boolean>(() => !motionOffNow(effects));
  const [ready, setReady] = useState(false);
  const doneRef = useRef(false);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const teardownRef = useRef<(() => void) | null>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    const td = teardownRef.current;
    teardownRef.current = null;
    if (td) {
      try {
        td();
      } catch {
        /* ignore */
      }
    }
    setAlive(false);
    onDoneRef.current();
  }, []);

  // 动效关闭 / 减少动效：不播镜头，立即结束（不等首帧）
  useEffect(() => {
    if (motionOffNow(effects)) finish();
  }, [effects, finish]);

  // 先让「幕布撤下 + 深色舞台」完成一次绘制，再开始贴图生成与着色器编译。
  // 否则点击后的重活会占住主线程，屏幕在几百毫秒内没有任何变化，手指会以为没点上。
  useEffect(() => {
    let raf = 0;
    let timer = 0;
    raf = requestAnimationFrame(() => {
      timer = window.setTimeout(() => setReady(true), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    // 动效关闭 / 减少动效：不播镜头，直接结束
    if (motionOffNow(effects)) {
      finish();
      return undefined;
    }
    const mount = mountRef.current;
    const root = rootRef.current;
    if (!mount || !root) {
      finish();
      return undefined;
    }

    const dur = clamp(durationMs, 2400, 2800);
    let disposed = false;
    let finished = false;
    let raf = 0;
    let hardTimer = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    const disposables: { dispose: () => void }[] = [];
    let onKey: ((e: KeyboardEvent) => void) | null = null;
    let onResize: (() => void) | null = null;

    const teardown = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(hardTimer);
      if (onKey) window.removeEventListener('keydown', onKey);
      if (onResize) window.removeEventListener('resize', onResize);
      disposables.forEach((d) => {
        try {
          d.dispose();
        } catch {
          /* ignore */
        }
      });
      disposables.length = 0;
      try {
        renderer?.dispose();
      } catch {
        /* ignore */
      }
      if (renderer && renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      renderer = null;
      root.style.opacity = '';
      mount.style.opacity = '';
    };
    teardownRef.current = teardown;

    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) {
        finish();
        return teardown;
      }

      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, 0);
      const canvas = renderer.domElement;
      canvas.className = 'globe-opening-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      mount.appendChild(canvas);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

      scene.add(new THREE.AmbientLight(0xfff4e2, 1.3));
      const key = new THREE.DirectionalLight(0xfff0d4, 1.15);
      key.position.set(-2.2, 2.4, 3.6);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xc9a25a, 0.7);
      rim.position.set(2.8, -1.2, -2.4);
      scene.add(rim);

      const group = new THREE.Group();
      group.rotation.order = 'YXZ';
      scene.add(group);

      const picked = pickGlobeTextureSize();
      const size = { width: Math.min(picked.width, 2048), height: Math.min(picked.height, 1024), coarse: true };
      const tex = makeGlobeTexture(atlas, size, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
      disposables.push(tex);
      const sphereGeo = new THREE.SphereGeometry(1, 96, 64);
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

      // 与 GlobeView 一致的柔和大气光晕：壳自身轮廓处淡出为 0
      const haloMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color('#d2ac6c') },
          uStrength: { value: 0.58 },
        },
        vertexShader:
          'varying vec3 vN; varying vec3 vV;' +
          'void main(){ vec4 wp = modelMatrix * vec4(position,1.0);' +
          'vN = normalize(mat3(modelMatrix) * normal);' +
          'vV = normalize(cameraPosition - wp.xyz);' +
          'gl_Position = projectionMatrix * viewMatrix * wp; }',
        fragmentShader:
          'uniform vec3 uColor; uniform float uStrength; varying vec3 vN; varying vec3 vV;' +
          'void main(){ float d = abs(dot(normalize(vN), normalize(vV)));' +
          ' float f = smoothstep(0.0, 0.42, d) * (0.55 + 0.45 * d);' +
          'gl_FragColor = vec4(uColor, f * uStrength); }',
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: true,
      });
      disposables.push(haloMat);
      const haloGeo = new THREE.SphereGeometry(1.085, 64, 40);
      disposables.push(haloGeo);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.renderOrder = 2;
      group.add(halo);

      /** 按视口比例算结束距离：球体占短边约 86%，竖屏也不裁切 */
      const fitCamera = () => {
        const w = mount.clientWidth || window.innerWidth || 1;
        const h = mount.clientHeight || window.innerHeight || 1;
        renderer!.setSize(w, h, false);
        const aspect = w / h;
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        const halfFov = (camera.fov * Math.PI) / 360;
        const k = Math.min(1, aspect) * 0.86;
        return Math.sqrt(1 + Math.pow(1 / (k * Math.tan(halfFov)), 2));
      };
      let endDist = fitCamera();
      onResize = () => {
        endDist = fitCamera();
      };
      window.addEventListener('resize', onResize);

      let start = 0;
      const startDist = endDist * 2.05 + 1.2;
      let lastRoot = -1;
      let lastStage = -1;

      const applyFrame = (tMs: number) => {
        const p = clamp(tMs / dur, 0, 1);
        const push = easeOutCubic(clamp(p / 0.86, 0, 1));
        const dist = startDist + (endDist - startDist) * push;
        camera.position.set(0, 0, dist);
        camera.lookAt(0, 0, 0);
        // 镜头推近的同时球体自转回正（克制，不做大幅飞越）
        group.rotation.y = -1.55 + 0.95 * easeOutCubic(p);
        group.rotation.x = 0.32 - 0.22 * easeOutCubic(p);
        // 深色舞台立即覆盖（幕布撤下后不闪纸面），球体画布淡入 180ms；最后 18% 整体淡出
        const stage = clamp(tMs / 180, 0, 1);
        const fadeOut = clamp(p <= 0.82 ? 1 : 1 - (p - 0.82) / 0.18, 0, 1);
        if (stage !== lastStage && (Math.abs(stage - lastStage) > 0.004 || stage === 0 || stage === 1)) {
          lastStage = stage;
          mount.style.opacity = stage.toFixed(3);
        }
        if (fadeOut !== lastRoot && (Math.abs(fadeOut - lastRoot) > 0.004 || fadeOut === 0 || fadeOut === 1)) {
          lastRoot = fadeOut;
          root.style.opacity = fadeOut.toFixed(3);
        }
        renderer!.render(scene, camera);
        return p;
      };

      const loop = () => {
        if (disposed) return;
        const p = applyFrame(performance.now() - start);
        if (p >= 1) {
          if (!finished) {
            finished = true;
            finish();
          }
          return;
        }
        raf = requestAnimationFrame(loop);
      };

      // 先渲染首帧（编译着色器、上传贴图），再开始计时：准备耗时不占镜头时长，
      // 画布淡入也真正从第一帧可见时才开始
      applyFrame(0);
      start = performance.now();
      raf = requestAnimationFrame(loop);

      // 兜底：标签页被节流 / rAF 停摆时也按时结束，不停在遮罩上
      hardTimer = window.setTimeout(() => {
        if (!disposed && !finished) {
          finished = true;
          finish();
        }
      }, dur + 500);

      onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (e.key === ' ' || e.key === 'Spacebar') e.preventDefault();
          finish();
        }
      };
      window.addEventListener('keydown', onKey);

      return teardown;
    } catch {
      finish();
      return teardown;
    }
  }, [atlas, effects, durationMs, finish, ready]);

  if (!alive) return null;

  return (
    <div
      ref={rootRef}
      className="globe-opening"
      data-globe-opening="1"
      role="dialog"
      aria-modal="true"
      aria-label="地球开场镜头"
      onPointerDown={finish}
      onClick={finish}
    >
      <div className="globe-opening-stage" ref={mountRef} aria-hidden="true" />
      <div className="globe-opening-hint" aria-hidden="true">轻触任意处跳过</div>
    </div>
  );
}
