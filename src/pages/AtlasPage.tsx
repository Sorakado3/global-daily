import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';
import Masthead from '../components/Masthead';
import type { AtlasData, CivNode, EraLayer, MapSpot, Place, TimelineData } from '../lib/data';

/** Three.js 体积较大：只在打开「文明关系球」时按需加载，不影响首屏 */
const GlobeView = lazy(() => import('../components/GlobeView'));

const W = 1000;
const H = 500;

function ll2xy(lon: number, lat: number): { x: number; y: number } {
  return { x: ((lon + 180) / 360) * W, y: ((90 - lat) / 180) * H };
}

interface View {
  s: number;
  tx: number;
  ty: number;
}

const IDENTITY: View = { s: 1, tx: 0, ty: 0 };

function clampView(v: View): View {
  const s = Math.min(6, Math.max(1, v.s));
  return {
    s,
    tx: Math.min(0, Math.max(W - W * s, v.tx)),
    ty: Math.min(0, Math.max(H - H * s, v.ty)),
  };
}

interface Focus {
  x: number;
  y: number;
}

interface MapCanvasProps {
  coast: string;
  focus: Focus | null;
  onSpotClick?: (id: string) => void;
  onBackgroundClick?: () => void;
  onResetView?: () => void;
  overlay?: ReactNode;
  children: ReactNode;
}

function MapCanvas({ coast, focus, onSpotClick, onBackgroundClick, onResetView, overlay, children }: MapCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(IDENTITY);
  const [dragging, setDragging] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null>(null);
  const pinchRef = useRef<{ dist: number; s: number; tx: number; ty: number; mid: { x: number; y: number } } | null>(null);

  const toSvg = (clientX: number, clientY: number): { x: number; y: number } => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: ((clientX - rect.left) / rect.width) * W, y: ((clientY - rect.top) / rect.height) * H };
  };

  useEffect(() => {
    if (focus) {
      const s = 2.6;
      setView(clampView({ s, tx: W / 2 - focus.x * s, ty: H / 2 - focus.y * s }));
    } else {
      setView(IDENTITY);
    }
  }, [focus?.x, focus?.y]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      const px = ((e.clientX - rect.left) / rect.width) * W;
      const py = ((e.clientY - rect.top) / rect.height) * H;
      const f = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      setView((v) => {
        const s = Math.min(6, Math.max(1, v.s * f));
        const wx = (px - v.tx) / v.s;
        const wy = (py - v.ty) / v.s;
        return clampView({ s, tx: px - wx * s, ty: py - wy * s });
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const zoomBy = (f: number) => {
    setView((v) => {
      const s = Math.min(6, Math.max(1, v.s * f));
      const wx = (W / 2 - v.tx) / v.s;
      const wy = (H / 2 - v.ty) / v.s;
      return clampView({ s, tx: W / 2 - wx * s, ty: H / 2 - wy * s });
    });
  };

  const resetView = () => {
    setView(IDENTITY);
    if (onResetView) onResetView();
    else onBackgroundClick?.();
  };

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('.map-overlay, .map-toolbar, .map-hint')) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 某些浏览器对合成事件不支持捕获，忽略 */
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      dragRef.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty, moved: false, id: e.pointerId };
      pinchRef.current = null;
      setDragging(true);
    } else if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const p1 = toSvg(pts[0].x, pts[0].y);
      const p2 = toSvg(pts[1].x, pts[1].y);
      pinchRef.current = {
        dist: Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)),
        s: view.s,
        tx: view.tx,
        ty: view.ty,
        mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
      };
      dragRef.current = null;
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.current.size >= 2 && pinchRef.current) {
      const pts = [...pointers.current.values()];
      const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
      const pm = toSvg((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      const pinch = pinchRef.current;
      const s = Math.min(6, Math.max(1, pinch.s * (dist / pinch.dist)));
      const wx = (pinch.mid.x - pinch.tx) / pinch.s;
      const wy = (pinch.mid.y - pinch.ty) / pinch.s;
      setView(clampView({ s, tx: pm.x - wx * s, ty: pm.y - wy * s }));
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    const rect = svgRef.current!.getBoundingClientRect();
    const dxS = (dx / rect.width) * W;
    const dyS = (dy / rect.height) * H;
    setView(clampView({ s: view.s, tx: drag.tx + dxS, ty: drag.ty + dyS }));
  };

  const endPointer = (e: ReactPointerEvent<SVGSVGElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (pointers.current.size === 0) {
      const drag = dragRef.current;
      const wasPinch = !!pinchRef.current;
      dragRef.current = null;
      pinchRef.current = null;
      setDragging(false);
      if (!cancelled && drag && !drag.moved && !wasPinch) {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const spot = el?.closest('[data-spot-id]');
        if (spot) {
          onSpotClick?.(spot.getAttribute('data-spot-id') ?? '');
        } else if (!el?.closest('.map-toolbar, .map-overlay')) {
          onBackgroundClick?.();
        }
      }
    } else if (pointers.current.size === 1) {
      const [id, p] = [...pointers.current.entries()][0];
      dragRef.current = { x: p.x, y: p.y, tx: view.tx, ty: view.ty, moved: true, id };
      pinchRef.current = null;
    }
  };

  return (
    <div className="map-frame">
      <svg
        ref={svgRef}
        className={`map-svg${dragging ? ' is-dragging' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="世界地图"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
      >
        <defs>
          <linearGradient id="seaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#cfdde4" />
            <stop offset="48%" stopColor="#b9cfd9" />
            <stop offset="100%" stopColor="#a9c3cf" />
          </linearGradient>
          <radialGradient id="seaGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <filter id="landShadow" x="-5%" y="-5%" width="110%" height="110%">
            <feDropShadow dx="0" dy="1.4" stdDeviation="1.6" floodColor="#1c1a17" floodOpacity="0.18" />
          </filter>
          <pattern id="mapGrid" width="50" height="50" patternUnits="userSpaceOnUse">
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#ffffff" strokeOpacity="0.32" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#seaGrad)" />
        <rect width={W} height={H} fill="url(#mapGrid)" />
        <circle cx="500" cy="250" r="300" className="sea-glow" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.s})`}>
          <path d={coast} className="land" data-land="true" />
          {children}
        </g>
      </svg>
      {overlay}
      <div className="map-toolbar">
        <button type="button" className="map-btn" aria-label="放大" onClick={() => zoomBy(1.35)}>
          <Plus size={15} />
        </button>
        <button type="button" className="map-btn" aria-label="缩小" onClick={() => zoomBy(1 / 1.35)}>
          <Minus size={15} />
        </button>
        <button type="button" className="map-btn" aria-label="重置视图" onClick={resetView}>
          <RotateCcw size={14} />
        </button>
      </div>
      <div className="map-hint">拖动平移 · 滚轮 / 双指缩放 · 点标注查看</div>
    </div>
  );
}

/* ------------------------------ 文明图谱 ------------------------------ */

function edgePath(a: CivNode, b: CivNode): { d: string; mx: number; my: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.min(46, len * 0.16);
  const cx = (a.x + b.x) / 2 + (-dy / len) * bend;
  const cy = (a.y + b.y) / 2 + (dx / len) * bend;
  return {
    d: `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`,
    mx: (a.x + 2 * cx + b.x) / 4,
    my: (a.y + 2 * cy + b.y) / 4,
  };
}

function GraphView({
  atlas,
  timeline,
  onOpenLesson,
}: {
  atlas: AtlasData;
  timeline: TimelineData;
  onOpenLesson: (lessonNo: number) => void;
}) {
  const [period, setPeriod] = useState<string>('all');
  const [activeId, setActiveId] = useState<string | null>(null);

  const nodeMap = useMemo(() => new Map(atlas.civs.map((c) => [c.id, c])), [atlas.civs]);
  const nodes = useMemo(
    () => atlas.civs.filter((c) => period === 'all' || c.period === period),
    [atlas.civs, period],
  );
  const ids = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);
  const edges = useMemo(
    () => atlas.links.filter((e) => ids.has(e.from) && ids.has(e.to)),
    [atlas.links, ids],
  );
  const active = activeId ? nodeMap.get(activeId) ?? null : null;
  const relatedIds = useMemo(() => {
    if (!active) return new Set<string>();
    const s = new Set<string>([active.id]);
    atlas.links.forEach((e) => {
      if (e.from === active.id) s.add(e.to);
      if (e.to === active.id) s.add(e.from);
    });
    return s;
  }, [active, atlas.links]);
  const focus = active ? { x: active.x, y: active.y } : null;

  const activeLinks = useMemo(
    () => (active ? atlas.links.filter((e) => e.from === active.id || e.to === active.id) : []),
    [active, atlas.links],
  );

  const changePeriod = (id: string) => {
    setPeriod(id);
    setActiveId(null);
  };

  const lessonNoOf = (id?: string) => (id ? Number(id.replace(/\D/g, '')) : 0);

  return (
    <div>
      <div className="section-head graph-head">
        <span className="eyebrow">CIVILIZATION GRAPH</span>
        <h2 className="section-title">文明图谱</h2>
        <p className="blend-note">点一个文明，看它如何与邻近的文明发生战争、贸易、技术传递和人口迁徙。</p>
      </div>

      <div className="filter-block">
        <div className="filter-row">
          <span className="filter-label">断代</span>
          <div className="filter-track">
            <button
              type="button"
              className={`chip${period === 'all' ? ' is-seal' : ''}`}
              onClick={() => changePeriod('all')}
            >
              全部
            </button>
            {timeline.periods.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`chip${period === p.id ? ' is-gold' : ''}`}
                onClick={() => changePeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <MapCanvas
        coast={atlas.map.coast}
        focus={focus}
        onSpotClick={(id) => setActiveId((cur) => (cur === id ? null : id))}
        onBackgroundClick={() => setActiveId(null)}
        onResetView={() => setActiveId(null)}
      >
        <defs>
          {Object.entries(atlas.linkTypes).map(([t, st]) => (
            <marker
              key={t}
              id={`arrow-${t}`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill={st.color} />
            </marker>
          ))}
        </defs>

        {edges.map((e) => {
          const a = nodeMap.get(e.from);
          const b = nodeMap.get(e.to);
          if (!a || !b) return null;
          const st = atlas.linkTypes[e.type];
          const { d, mx, my } = edgePath(a, b);
          const isRelated = !!active && (e.from === active.id || e.to === active.id);
          const dim = !!active && !isRelated;
          const showLabel = isRelated || period !== 'all';
          return (
            <g key={`${e.from}-${e.to}-${e.type}`} opacity={dim ? 0.08 : isRelated ? 1 : 0.62}>
              <path
                d={d}
                fill="none"
                stroke={st.color}
                strokeWidth={isRelated ? st.width + 0.5 : st.width}
                strokeDasharray={st.dash || undefined}
                strokeLinecap="round"
                markerEnd={`url(#arrow-${e.type})`}
                className={isRelated ? 'edge-flow' : undefined}
              />
              {showLabel && (
                <text
                  x={mx}
                  y={my - 4}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={700}
                  fill={st.color}
                  stroke="#f7f2e6"
                  strokeWidth={3}
                  paintOrder="stroke"
                >
                  {e.label}
                </text>
              )}
            </g>
          );
        })}

        {nodes.map((n) => {
          const isActive = activeId === n.id;
          const dim = !!active && !relatedIds.has(n.id);
          return (
            <g
              key={n.id}
              className={`atlas-node${isActive ? ' is-active' : ''}`}
              data-spot-id={n.id}
              opacity={dim ? 0.35 : 1}
            >
              <circle className="node-halo" cx={n.x} cy={n.y} r={isActive ? 22 : 18} fill={n.color} opacity={0.24} />
              <circle className="node-core" cx={n.x} cy={n.y} r={isActive ? 14 : 12} fill={n.color} />
              <text
                className="node-label"
                x={n.x}
                y={n.y - 20}
                textAnchor="middle"
                fontSize={isActive ? 16 : 14.5}
                fontWeight={800}
                fill="#1c1a17"
                stroke="#f8f3e7"
                strokeWidth={3.4}
                paintOrder="stroke"
              >
                {n.name}
              </text>
            </g>
          );
        })}
      </MapCanvas>

      <div className="map-legend">
        {Object.entries(atlas.linkTypes).map(([t, st]) => (
          <span className="lg" key={t}>
            <svg width="26" height="8" aria-hidden="true">
              <line
                x1="1"
                y1="4"
                x2="25"
                y2="4"
                stroke={st.color}
                strokeWidth={st.width}
                strokeDasharray={st.dash || undefined}
                strokeLinecap="round"
              />
            </svg>
            {st.label}
          </span>
        ))}
        <span className="hint">点节点查看关联</span>
      </div>

      {active && (
        <div className="atlas-detail paper-card pop-anim">
          <div className="atlas-detail-head">
            <div className="atlas-detail-name">{active.name}</div>
            <button type="button" className="icon-btn close-x" aria-label="关闭详情" onClick={() => setActiveId(null)}>
              <X size={15} />
            </button>
          </div>
          <p className="atlas-detail-desc">{active.desc}</p>
          {activeLinks.length > 0 && (
            <div className="atlas-detail-links">
              {activeLinks.map((e, i) => {
                const isFrom = e.from === active.id;
                const otherId = isFrom ? e.to : e.from;
                const other = nodeMap.get(otherId);
                const st = atlas.linkTypes[e.type];
                return (
                  <div className="atlas-link-row" key={`${e.from}-${e.to}-${e.type}-${i}`}>
                    <i style={{ background: st?.color ?? '#b5322b' }} />
                    <span>
                      <b>{st?.label ?? e.type}</b> · {isFrom ? '→' : '←'} {other?.name ?? otherId} — {e.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {active.lesson && (
            <div className="sheet-actions">
              <button
                type="button"
                className="btn btn-seal btn-block"
                onClick={() => onOpenLesson(lessonNoOf(active.lesson))}
              >
                打开第 {lessonNoOf(active.lesson)} 课 →
              </button>
            </div>
          )}
        </div>
      )}
      {!active && (
        <div className="atlas-detail paper-card">
          <p className="atlas-detail-desc" style={{ margin: 0 }}>
            当前显示 {nodes.length} 个文明、{edges.length} 条关联。点一个节点，地图会把它拉到画面中央并列出所有连线。
          </p>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ 古今对照 ------------------------------ */

function eraColor(side: 'a' | 'b') {
  return side === 'a' ? '#2f5876' : '#b5322b';
}

function CompareView({ atlas }: { atlas: AtlasData }) {
  const eras = atlas.eras;
  const [idxA, setIdxA] = useState(0);
  const [idxB, setIdxB] = useState(() => Math.max(0, eras.length - 1));
  const [blend, setBlend] = useState(55);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);

  const eraA: EraLayer | undefined = eras[idxA];
  const eraB: EraLayer | undefined = eras[idxB];

  if (!eraA || !eraB) {
    return (
      <div className="today-empty">
        时代数据还没准备好，暂时无法对照。
      </div>
    );
  }

  const pickSpot = (id: string) => {
    const [side, idxStr] = id.split(':');
    const i = Number(idxStr);
    const spot = (side === 'a' ? eraA.spots : side === 'b' ? eraB.spots : [])[i] ?? null;
    if (!spot || !Number.isFinite(i)) return;
    if (activeId === id) {
      setActiveId(null);
      setFocus(null);
      return;
    }
    const p = ll2xy(spot.lon, spot.lat);
    setActiveId(id);
    setFocus({ x: p.x, y: p.y });
  };

  const activeParts = activeId?.split(':') ?? [];
  const activeSide: 'a' | 'b' = activeParts[0] === 'b' ? 'b' : 'a';
  const activeIdx = activeId ? Number(activeParts[1]) : NaN;
  const activeSpot: MapSpot | null =
    activeId && Number.isFinite(activeIdx)
      ? (activeSide === 'a' ? eraA.spots : eraB.spots)[activeIdx] ?? null
      : null;
  const activeEra = activeSide === 'a' ? eraA : eraB;

  const renderSpots = (spots: MapSpot[], side: 'a' | 'b') =>
    spots.map((s, i) => {
      const p = ll2xy(s.lon, s.lat);
      const id = `${side}:${i}`;
      const isActive = activeId === id;
      const color = s.color || eraColor(side);
      const labelY = side === 'a' ? p.y - 11 : p.y + 22;
      return (
        <g key={id} data-spot-id={id} className="spot-node">
          {isActive && (
            <circle
              className="spot-pulse"
              cx={p.x}
              cy={p.y}
              r={13}
              fill="none"
              stroke={color}
              strokeWidth={1.3}
            />
          )}
          <circle
            cx={p.x}
            cy={p.y}
            r={isActive ? 7.5 : 5}
            fill={color}
            stroke="#fbf7ee"
            strokeWidth={1.6}
          />
          <text
            x={p.x}
            y={labelY}
            textAnchor="middle"
            fontSize={12.5}
            fontWeight={700}
            fill="#1c1a17"
            stroke="#f8f3e7"
            strokeWidth={3.2}
            paintOrder="stroke"
          >
            {s.name}
          </text>
        </g>
      );
    });

  return (
    <div>
      <div className="section-head graph-head">
        <span className="eyebrow">THEN &amp; NOW</span>
        <h2 className="section-title">古今对照</h2>
        <p className="blend-note">同一张地图上叠两个时代：蓝色是左边那个时代，朱红是右边那个时代。拖动滑块看重心如何转移。</p>
      </div>

      <div className="compare-pickers">
        <div className="picker">
          <select
            value={idxA}
            aria-label="选择时代 A"
            onChange={(e) => {
              setIdxA(Number(e.target.value));
              setActiveId(null);
              setFocus(null);
            }}
          >
            {eras.map((e, i) => (
              <option key={e.label + i} value={i}>
                {e.label}
              </option>
            ))}
          </select>
        </div>
        <span className="vs">VS</span>
        <div className="picker">
          <select
            value={idxB}
            aria-label="选择时代 B"
            onChange={(e) => {
              setIdxB(Number(e.target.value));
              setActiveId(null);
              setFocus(null);
            }}
          >
            {eras.map((e, i) => (
              <option key={e.label + i} value={i}>
                {e.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <MapCanvas
        coast={atlas.map.coast}
        focus={focus}
        onSpotClick={pickSpot}
        onBackgroundClick={() => {
          setActiveId(null);
          setFocus(null);
        }}
        onResetView={() => {
          setActiveId(null);
          setFocus(null);
        }}
        overlay={
          <div className="map-overlay">
            <span className="era-badge">
              <i style={{ background: eraColor('a') }} />
              {eraA.label}
            </span>
            <span className="era-badge" style={{ opacity: 0.35 + (blend / 100) * 0.65 }}>
              <i style={{ background: eraColor('b') }} />
              {eraB.label}
            </span>
          </div>
        }
      >
        <g>{renderSpots(eraA.spots, 'a')}</g>
        <g opacity={blend / 100}>{renderSpots(eraB.spots, 'b')}</g>
      </MapCanvas>

      <div className="blend-row">
        <span className="blend-label">叠化</span>
        <input
          className="blend"
          type="range"
          min={0}
          max={100}
          value={blend}
          aria-label="右侧时代的叠化程度"
          onChange={(e) => setBlend(Number(e.target.value))}
        />
        <span className="blend-val">{blend}%</span>
      </div>
      <p className="blend-note">
        叠化越高，{eraB.label}的标注越清晰；为 0% 时只剩{eraA.label}。点任一标注可以聚焦，并查看它的新闻与课程。
      </p>

      {activeSpot && (
        <div className="today-detail paper-card pop-anim">
          <div className="today-source">
            {activeEra.label} · {activeSide === 'a' ? '西元对照 A' : '西元对照 B'}
          </div>
          <p className="today-news" style={{ fontFamily: 'var(--serif)', fontSize: 18, fontWeight: 800 }}>
            {activeSpot.name}
          </p>
          <p className="today-source" style={{ marginTop: 4 }}>
            经度 {activeSpot.lon}° · 纬度 {activeSpot.lat}° · 标注来自 eras 图层
          </p>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ 今日之地 ------------------------------ */

function TodayView({
  atlas,
  places,
  onOpenLesson,
}: {
  atlas: AtlasData;
  places: Place[];
  onOpenLesson: (lessonNo: number) => void;
}) {
  const list = useMemo(() => (places.length ? places : atlas.todayPlaces), [places, atlas.todayPlaces]);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => {
    setActiveIdx(null);
  }, [list]);

  const active = activeIdx !== null && activeIdx < list.length ? list[activeIdx] : null;
  const activePos = active ? ll2xy(active.lon, active.lat) : null;
  const focus = activePos;

  const pick = (i: number) => {
    if (activeIdx === i) {
      setActiveIdx(null);
      return;
    }
    setActiveIdx(i);
  };

  const lessonNoOf = (id?: string) => {
    if (!id) return 0;
    const n = Number(String(id).replace(/\D/g, ''));
    return Number.isFinite(n) ? n : 0;
  };

  return (
    <div>
      <div className="section-head graph-head">
        <span className="eyebrow">WHERE THE NEWS IS</span>
        <h2 className="section-title">今日之地</h2>
        <p className="blend-note">把今天的新闻放回地图：红点是消息发生的地方，点开就能和编年卷里的历史课对上话。</p>
      </div>

      {list.length === 0 ? (
        <div className="today-empty">这一期还没有标注新闻地点。</div>
      ) : (
        <>
          <MapCanvas
            coast={atlas.map.coast}
            focus={focus}
            onSpotClick={(id) => {
              const i = Number(id);
              if (Number.isFinite(i)) pick(i);
            }}
            onBackgroundClick={() => setActiveIdx(null)}
            onResetView={() => setActiveIdx(null)}
          >
            {list.map((p, i) => {
              const pos = ll2xy(p.lon, p.lat);
              const isActive = activeIdx === i;
              return (
                <g key={`${p.name}-${i}`} data-spot-id={String(i)} className="spot-node">
                  {isActive && (
                    <circle className="spot-pulse" cx={pos.x} cy={pos.y} r={14} fill="none" stroke="#b5322b" strokeWidth={1.3} />
                  )}
                  <circle cx={pos.x} cy={pos.y} r={isActive ? 8.5 : 6.5} fill="#b5322b" stroke="#fbf7ee" strokeWidth={1.8} />
                  <text
                    x={pos.x}
                    y={pos.y + 3.4}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={800}
                    fill="#fff8ea"
                  >
                    {i + 1}
                  </text>
                  {isActive && (
                    <text
                      x={pos.x}
                      y={pos.y - 15}
                      textAnchor="middle"
                      fontSize={14}
                      fontWeight={800}
                      fill="#1c1a17"
                      stroke="#f8f3e7"
                      strokeWidth={3.4}
                      paintOrder="stroke"
                    >
                      {p.name}
                    </text>
                  )}
                </g>
              );
            })}
          </MapCanvas>

          <div className="today-chips" role="tablist" aria-label="新闻地点">
            {list.map((p, i) => (
              <button
                key={`${p.name}-${i}`}
                type="button"
                className={`today-chip${activeIdx === i ? ' is-active' : ''}`}
                onClick={() => pick(i)}
              >
                <i />
                {i + 1}. {p.name}
              </button>
            ))}
          </div>

          {active && (
            <div className="today-detail paper-card pop-anim">
              <div className="today-source">{active.source || '今日世界 · 新闻里的地点'}</div>
              <p className="today-news">{active.news}</p>
              {lessonNoOf(active.lesson) > 0 && (
                <div className="today-link">
                  <span className="eyebrow">古今对照 · 第 {lessonNoOf(active.lesson)} 课</span>
                  <p>{active.linkText || '打开对应的历史课程，看看这一幕从何而来。'}</p>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => onOpenLesson(lessonNoOf(active.lesson))}
                  >
                    打开对应历史课 →
                  </button>
                </div>
              )}
            </div>
          )}
          {!active && (
            <div className="today-empty">点地图上的红点，或上面的地点按钮，查看这条新闻和它背后的历史课。</div>
          )}
        </>
      )}
    </div>
  );
}

/* ------------------------------ 页面 ------------------------------ */

interface Props {
  atlas: AtlasData;
  timeline: TimelineData;
  places: Place[];
  onOpenLesson: (lessonNo: number) => void;
}

export default function AtlasPage({ atlas, timeline, places, onOpenLesson }: Props) {
  const [tab, setTab] = useState<'graph' | 'globe' | 'compare' | 'today'>('globe');

  return (
    <div className="page-enter">
      <Masthead
        kicker="ATLAS · 地图集"
        title={
          <>
            文明<em>地图集</em>
          </>
        }
        sub="拖动、缩放、点选——让文明在 3D 地球上相连，也能摊开在一张世界地图上"
      />

      <div className="seg view-seg view-seg-4" role="tablist" aria-label="地图集视图">
        <button type="button" className={tab === 'globe' ? 'is-active' : ''} onClick={() => setTab('globe')}>
          3D 地球
        </button>
        <button type="button" className={tab === 'graph' ? 'is-active' : ''} onClick={() => setTab('graph')}>
          文明图谱
        </button>
        <button type="button" className={tab === 'compare' ? 'is-active' : ''} onClick={() => setTab('compare')}>
          古今对照
        </button>
        <button type="button" className={tab === 'today' ? 'is-active' : ''} onClick={() => setTab('today')}>
          今日之地
        </button>
      </div>

      <div key={tab} className="atlas-view">
        {tab === 'graph' && (
          <GraphView atlas={atlas} timeline={timeline} onOpenLesson={onOpenLesson} />
        )}
        {tab === 'compare' && <CompareView atlas={atlas} />}
        {tab === 'today' && <TodayView atlas={atlas} places={places} onOpenLesson={onOpenLesson} />}
        {tab === 'globe' && (
          <Suspense fallback={<div className="globe-loading paper-card">正在铺开 3D 地球…</div>}>
            <GlobeView atlas={atlas} timeline={timeline} onOpenLesson={onOpenLesson} />
          </Suspense>
        )}
      </div>

      <p className="footnote">地图为经纬度等距投影示意 · 海岸线来自内置世界轮廓数据</p>
    </div>
  );
}
