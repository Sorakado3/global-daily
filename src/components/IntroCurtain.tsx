import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { pickQuote } from '../lib/quotes';
import './intro-curtain.css';

interface Props {
  effects: boolean;   // 动效开关（false 时只显示静态画面）
  onEnter: () => void;
}

const LAST_KEY = 'hqd:intro:last';

function readLast(): string | undefined {
  try {
    return window.sessionStorage.getItem(LAST_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** 金尘粒子：位置 / 大小 / 时长在挂载时随机一次 */
interface Mote {
  left: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
}

const TICK_COUNT = 60;

export default function IntroCurtain({ effects, onEnter }: Props) {
  const [quote] = useState(() => pickQuote(readLast()));

  useEffect(() => {
    try {
      window.sessionStorage.setItem(LAST_KEY, quote.text);
    } catch {
      /* sessionStorage 不可用时忽略 */
    }
  }, [quote.text]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        if (e.key === ' ') e.preventDefault();
        onEnter();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onEnter]);

  const motes = useMemo<Mote[]>(() => {
    const out: Mote[] = [];
    for (let i = 0; i < 14; i += 1) {
      out.push({
        left: Math.round(Math.random() * 100),
        size: 1 + Math.random() * 2.2,
        delay: Math.random() * 12,
        duration: 14 + Math.random() * 16,
        drift: Math.round((Math.random() * 60 - 30)),
      });
    }
    return out;
  }, []);

  const chars = useMemo(() => Array.from(quote.text), [quote.text]);

  return (
    <div
      className={`intro-curtain${effects ? '' : ' intro-curtain--still'}`}
      role="dialog"
      aria-modal="true"
      aria-label="开卷序章"
      onClick={onEnter}
    >
      {/* 远山 / 墨雾 */}
      <div className="intro-scene" aria-hidden="true">
        <svg className="intro-mountains" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice">
          <g className="intro-ridge intro-ridge--far">
            <path d="M0,430 L120,368 L240,404 L360,332 L480,382 L600,318 L720,372 L840,300 L960,364 L1080,330 L1200,392 L1200,600 L0,600 Z" />
            <path d="M0,430 L120,368 L240,404 L360,332 L480,382 L600,318 L720,372 L840,300 L960,364 L1080,330 L1200,392 L1200,600 L0,600 Z" transform="translate(1200,0)" />
          </g>
          <g className="intro-ridge intro-ridge--mid">
            <path d="M0,478 L140,440 L280,472 L420,424 L560,466 L700,418 L840,462 L980,428 L1120,468 L1200,446 L1200,600 L0,600 Z" />
            <path d="M0,478 L140,440 L280,472 L420,424 L560,466 L700,418 L840,462 L980,428 L1120,468 L1200,446 L1200,600 L0,600 Z" transform="translate(1200,0)" />
          </g>
          <g className="intro-ridge intro-ridge--near">
            <path d="M0,520 L160,496 L320,524 L480,490 L640,518 L800,488 L960,516 L1120,492 L1200,510 L1200,600 L0,600 Z" />
            <path d="M0,520 L160,496 L320,524 L480,490 L640,518 L800,488 L960,516 L1120,492 L1200,510 L1200,600 L0,600 Z" transform="translate(1200,0)" />
          </g>
        </svg>
        <span className="intro-mist intro-mist--a" />
        <span className="intro-mist intro-mist--b" />
      </div>

      {/* 时间星盘 / 年轮 */}
      <div className="intro-dial" aria-hidden="true">
        <svg viewBox="0 0 400 400">
          <circle className="intro-dial-circle intro-dial-circle--outer" cx="200" cy="200" r="186" />
          <circle className="intro-dial-circle" cx="200" cy="200" r="150" />
          <circle className="intro-dial-circle intro-dial-circle--thin" cx="200" cy="200" r="112" />
          <circle className="intro-dial-circle intro-dial-circle--thin" cx="200" cy="200" r="74" />
          <circle className="intro-dial-circle intro-dial-circle--core" cx="200" cy="200" r="34" />
          <g className="intro-dial-ticks">
            {Array.from({ length: TICK_COUNT }, (_, i) => {
              const long = i % 5 === 0;
              const angle = (i / TICK_COUNT) * Math.PI * 2;
              const r1 = long ? 158 : 168;
              const r2 = 180;
              const x1 = 200 + Math.cos(angle) * r1;
              const y1 = 200 + Math.sin(angle) * r1;
              const x2 = 200 + Math.cos(angle) * r2;
              const y2 = 200 + Math.sin(angle) * r2;
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={long ? 'is-long' : ''} />;
            })}
          </g>
          <g className="intro-dial-ticks intro-dial-ticks--inner">
            {Array.from({ length: TICK_COUNT / 2 }, (_, i) => {
              const angle = (i / (TICK_COUNT / 2)) * Math.PI * 2;
              const x1 = 200 + Math.cos(angle) * 40;
              const y1 = 200 + Math.sin(angle) * 40;
              const x2 = 200 + Math.cos(angle) * 66;
              const y2 = 200 + Math.sin(angle) * 66;
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
            })}
          </g>
        </svg>
        <span className="intro-dial-label intro-dial-label--old">前 3000</span>
        <span className="intro-dial-label intro-dial-label--now">今天</span>
      </div>

      {/* 金尘 */}
      <div className="intro-dust" aria-hidden="true">
        {motes.map((m, i) => (
          <i
            key={i}
            className="intro-mote"
            style={
              {
                left: `${m.left}%`,
                width: `${m.size}px`,
                height: `${m.size}px`,
                animationDelay: `${m.delay}s`,
                animationDuration: `${m.duration}s`,
                '--intro-drift': `${m.drift}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>

      {/* 顶部题头 */}
      <div className="intro-eyebrow" aria-hidden="true">THE GLOBAL DAILY · 环球日报</div>

      {/* 名句 */}
      <div className="intro-content">
        <p className="intro-quote">
          {chars.map((ch, i) => (
            <span key={i} className="intro-char" style={{ animationDelay: `${120 + i * 46}ms` }}>
              {ch}
            </span>
          ))}
        </p>
        <div className="intro-source">{quote.source}</div>
        {quote.original ? <div className="intro-original">{quote.original}</div> : null}
      </div>

      {/* 底部提示 */}
      <div className="intro-hint" aria-hidden="true">
        <span className="intro-hint-text">轻触屏幕 · 展卷</span>
        <svg className="intro-hint-arrow" viewBox="0 0 24 24">
          <path d="M4 9 L12 17 L20 9" />
        </svg>
      </div>

      <div className="intro-corner" aria-hidden="true">世界历史长卷</div>
    </div>
  );
}
