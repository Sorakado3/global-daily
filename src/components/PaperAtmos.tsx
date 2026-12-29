import { useEffect, useRef } from 'react';
import type * as React from 'react';
import './paper-atmos.css';

/* ── 粒子/线条的数据结构 ───────────────────────────────────────── */

interface Dust {
  x: number;      // 基准横坐标（正弦漂移围绕它）
  y: number;
  r: number;      // 半径 0.8 – 2.6
  vy: number;     // 上浮速度 px/s：6 – 18
  amp: number;    // 左右漂移幅度
  phase: number;  // 正弦相位
  freq: number;   // 呼吸/漂移频率
  alpha: number;  // 峰值透明度
  light: boolean; // 米色亮尘 / 暖金暗尘
}

interface Fiber {
  x: number;
  y: number;
  len: number;    // 6 – 14
  angle: number;
  bend: number;   // 弧度微弯
  vx: number;     // 横向漂移 px/s
  vy: number;
  spin: number;   // 旋转 rad/s
  alpha: number;  // 0.04 – 0.08
}

interface Ripple {
  x: number;
  y: number;
  born: number;   // performance.now()
  dur: number;    // 800 – 1000ms
  maxR: number;   // 64 – 90
  seal: boolean;  // 墨色 / 极淡朱印色
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  dur: number;
  r: number;
}

/* ── 参数常量 ─────────────────────────────────────────────────── */

const DUST_MAX = 22;
const DUST_MIN = 10;
const AREA_PER_DUST = 38000;   // 每 ~38000px² 一粒尘，小屏自然更少

const FIBER_MAX = 8;
const FIBER_MIN = 5;
const AREA_PER_FIBER = 130000;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

function makeDust(w: number, h: number): Dust {
  const light = Math.random() < 0.45;
  return {
    x: rand(0, w),
    y: rand(0, h),
    r: rand(0.8, 2.6),
    vy: rand(6, 18),
    amp: rand(6, 26),
    phase: rand(0, Math.PI * 2),
    freq: rand(0.16, 0.5),
    alpha: light ? rand(0.12, 0.32) : rand(0.1, 0.35),
    light,
  };
}

function makeFiber(w: number, h: number): Fiber {
  return {
    x: rand(0, w),
    y: rand(0, h),
    len: rand(6, 14),
    angle: rand(-Math.PI, Math.PI),
    bend: rand(0.4, 1.6),
    vx: rand(-3, 3),
    vy: rand(-1.2, 1.2),
    spin: rand(-0.05, 0.05),
    alpha: rand(0.04, 0.08),
  };
}

/* ── 组件 ─────────────────────────────────────────────────────── */

/**
 * 全站宣纸氛围动画层：宣纸上的金沙浮尘、墨纤维、点击墨涟漪与极淡光晕。
 * 纯 2D canvas 程序化绘制，零依赖零素材；pointer-events: none，不拦截交互。
 */
export default function PaperAtmos(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const el = canvas;
    const maybeCtx = el.getContext('2d');
    if (!maybeCtx) return;
    const ctx = maybeCtx;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

    let w = 0;
    let h = 0;
    let dpr = 1;
    let dust: Dust[] = [];
    let fibers: Fiber[] = [];
    let ripples: Ripple[] = [];
    let sparks: Spark[] = [];

    let raf = 0;
    let last = 0;
    let running = false;
    let activeTimer = 0;

    /** 点击时把纸纹画布临时抬到页面内容上方，让涟漪与碎屑全站可见；停手后回落 */
    function wake(): void {
      el.classList.add('is-active');
      window.clearTimeout(activeTimer);
      activeTimer = window.setTimeout(() => el.classList.remove('is-active'), 1200);
    }

    const glow = { x: 0, y: 0, tx: 0, ty: 0, alpha: 0, lastMove: 0, active: false };

    const fxOff = () => document.documentElement.dataset.fx === 'off';
    const enabled = () => !mq.matches && !fxOff();

    function clearCanvas(): void {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function syncCounts(): void {
      const area = Math.max(1, w * h);
      const dustTarget = Math.max(
        DUST_MIN,
        Math.min(DUST_MAX, Math.round(area / AREA_PER_DUST)),
      );
      const fiberTarget = Math.max(
        FIBER_MIN,
        Math.min(FIBER_MAX, Math.round(area / AREA_PER_FIBER) + 2),
      );
      while (dust.length < dustTarget) dust.push(makeDust(w, h));
      if (dust.length > dustTarget) dust.length = dustTarget;
      while (fibers.length < fiberTarget) fibers.push(makeFiber(w, h));
      if (fibers.length > fiberTarget) fibers.length = fiberTarget;
    }

    function resize(): void {
      w = Math.max(1, window.innerWidth);
      h = Math.max(1, window.innerHeight);
      dpr = Math.min(1.5, window.devicePixelRatio || 1);
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      syncCounts();
    }

    function drawDust(dt: number, time: number): void {
      for (const d of dust) {
        d.y -= d.vy * dt;
        if (d.y < -d.r * 2) {
          d.y = h + d.r + rand(0, 40);
          d.x = rand(0, w);
        }
        const x = d.x + Math.sin(time * d.freq + d.phase) * d.amp;
        const breathe = 0.65 + 0.35 * Math.sin(time * d.freq * 1.7 + d.phase * 1.3);
        const a = Math.max(0.04, Math.min(0.35, d.alpha * breathe));
        ctx.fillStyle = d.light
          ? 'rgba(240,225,190,' + a.toFixed(3) + ')'
          : 'rgba(190,150,90,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawFibers(dt: number): void {
      ctx.lineCap = 'round';
      for (const f of fibers) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.angle += f.spin * dt;
        if (f.x < -f.len - 4) f.x = w + f.len + rand(0, 20);
        if (f.x > w + f.len + 4) f.x = -f.len - rand(0, 20);
        if (f.y < -f.len - 4) f.y = h + f.len + rand(0, 20);
        if (f.y > h + f.len + 4) f.y = -f.len - rand(0, 20);

        const dx = Math.cos(f.angle) * f.len;
        const dy = Math.sin(f.angle) * f.len;
        const mx = f.x + dx * 0.5 - Math.sin(f.angle) * f.bend;
        const my = f.y + dy * 0.5 + Math.cos(f.angle) * f.bend;

        ctx.strokeStyle = 'rgba(74,52,34,' + f.alpha.toFixed(3) + ')';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.quadraticCurveTo(mx, my, f.x + dx, f.y + dy);
        ctx.stroke();
      }
    }

    function drawRipples(now: number): void {
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const r = ripples[i];
        const p = (now - r.born) / r.dur;
        if (p >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        if (p < 0) continue;
        const ease = 1 - Math.pow(1 - p, 3);
        const radius = 4 + (r.maxR - 4) * ease;
        const fade = 1 - p;
        const a = (r.seal ? 0.1 : 0.16) * fade * fade;
        if (a <= 0.002) continue;
        ctx.strokeStyle = r.seal
          ? 'rgba(181,50,43,' + a.toFixed(4) + ')'
          : 'rgba(120,82,44,' + a.toFixed(4) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    function drawSparks(now: number, dt: number): void {
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i];
        const p = (now - s.born) / s.dur;
        if (p >= 1) {
          sparks.splice(i, 1);
          continue;
        }
        if (p < 0) continue;
        s.x += s.vx * dt;
        s.y -= s.vy * dt;
        s.vy -= 12 * dt;
        const a = (1 - p) * 0.5;
        ctx.fillStyle = 'rgba(206,170,104,' + a.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawGlow(dt: number, now: number): void {
      if (!glow.active) return;
      const since = now - glow.lastMove;
      const target = since > 1600 ? 0 : 0.05;
      glow.alpha += (target - glow.alpha) * Math.min(1, dt * 3.2);
      if (glow.alpha <= 0.002) {
        glow.active = false;
        return;
      }
      const k = Math.min(1, dt * 6);
      glow.x += (glow.tx - glow.x) * k;
      glow.y += (glow.ty - glow.y) * k;

      const grad = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, 120);
      const a = glow.alpha;
      grad.addColorStop(0, 'rgba(214,176,110,' + a.toFixed(4) + ')');
      grad.addColorStop(0.55, 'rgba(206,166,104,' + (a * 0.35).toFixed(4) + ')');
      grad.addColorStop(1, 'rgba(200,160,100,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(glow.x, glow.y, 120, 0, Math.PI * 2);
      ctx.fill();
    }

    let tick = 0;
    function frame(now: number): void {
      if (!running) return;
      tick++;
      if (tick % 2) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      drawDust(dt, now / 1000);
      drawFibers(dt);
      drawRipples(now);
      drawSparks(now, dt);
      drawGlow(dt, now);

      raf = requestAnimationFrame(frame);
    }

    function start(): void {
      if (running || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function stop(): void {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }

    /** 开关态同步：关闭时彻底停画并清空画布 */
    function sync(): void {
      if (enabled()) {
        start();
      } else {
        window.clearTimeout(activeTimer);
        el.classList.remove('is-active');
        stop();
        ripples.length = 0;
        sparks.length = 0;
        glow.active = false;
        clearCanvas();
      }
    }

    /** 触屏：按下先记账，只有没滑动的“轻点”才放水花，滑动翻页不再溅起一大片 */
    let touchDown: { id: number; x: number; y: number } | null = null;

    function burst(x: number, y: number): void {
      if (!enabled() || document.hidden) return;
      wake();
      const now = performance.now();
      const seal = Math.random() < 0.28;
      ripples.push({
        x,
        y,
        born: now,
        dur: rand(800, 1000),
        maxR: rand(64, 90),
        seal,
      });
      if (Math.random() < 0.55) {
        ripples.push({
          x,
          y,
          born: now + rand(60, 160),
          dur: rand(800, 1000),
          maxR: rand(52, 80),
          seal: !seal,
        });
      }
      const n = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i += 1) {
        const ang = rand(0, Math.PI * 2);
        const dist = rand(2, 16);
        sparks.push({
          x: x + Math.cos(ang) * dist,
          y: y + Math.sin(ang) * dist,
          vx: Math.cos(ang) * rand(2, 10),
          vy: rand(10, 30),
          born: now,
          dur: rand(600, 1000),
          r: rand(0.6, 1.4),
        });
      }
    }

    function onPointerDown(e: PointerEvent): void {
      if (e.pointerType !== 'mouse') {
        touchDown = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      burst(e.clientX, e.clientY);
    }

    function onPointerUp(e: PointerEvent): void {
      if (!touchDown || touchDown.id !== e.pointerId) return;
      const d = touchDown;
      touchDown = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 10) burst(e.clientX, e.clientY);
    }

    function onPointerCancel(e: PointerEvent): void {
      if (touchDown && touchDown.id === e.pointerId) touchDown = null;
    }

    function onPointerMove(e: PointerEvent): void {
      if (!enabled() || document.hidden) return;
      if (touchDown && e.pointerId === touchDown.id && Math.hypot(e.clientX - touchDown.x, e.clientY - touchDown.y) > 10) {
        touchDown = null;
      }
      if (e.pointerType === 'touch' || !finePointer.matches) return;
      glow.tx = e.clientX;
      glow.ty = e.clientY;
      glow.lastMove = performance.now();
      if (!glow.active) {
        glow.x = glow.tx;
        glow.y = glow.ty;
      }
      glow.active = true;
    }

    function onVisibility(): void {
      if (document.hidden) {
        stop();
      } else {
        sync();
      }
    }

    function onMqChange(): void {
      sync();
    }

    const observer = new MutationObserver(() => {
      sync();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-fx'],
    });

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerCancel, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    mq.addEventListener('change', onMqChange);

    resize();
    sync();

    return () => {
      window.clearTimeout(activeTimer);
      el.classList.remove('is-active');
      stop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibility);
      mq.removeEventListener('change', onMqChange);
      observer.disconnect();
      dust = [];
      fibers = [];
      ripples = [];
      sparks = [];
      clearCanvas();
    };
  }, []);

  return <canvas ref={canvasRef} className="paper-atmos" aria-hidden="true" />;
}
