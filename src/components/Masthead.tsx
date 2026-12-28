import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { formatDateShort } from '../lib/color';
import { useMotion } from '../lib/motion';

/**
 * 把标题拆成逐字 span（Character reveal）。保留原有的元素层级（例如 <em>）。
 * 每个字带 60ms 递增延迟，由 CSS 的 .mh-char 负责入场。
 */
function splitChars(node: ReactNode, counter: { i: number }): ReactNode {
  return Children.map(node, (child) => {
    if (typeof child === 'string' || typeof child === 'number') {
      return Array.from(String(child)).map((ch) => {
        counter.i += 1;
        return (
          <span key={counter.i} className="mh-char" style={{ animationDelay: `${120 + counter.i * 60}ms` }}>
            {ch}
          </span>
        );
      });
    }
    if (isValidElement(child)) {
      const el = child as ReactElement<{ children?: ReactNode }>;
      if (el.props.children === undefined) return el;
      return cloneElement(el, undefined, splitChars(el.props.children, counter));
    }
    return child;
  });
}

interface Props {
  kicker: string;
  title: ReactNode;
  sub?: ReactNode;
}

/** 每页共用的报头：刊期条 + 大标题 + 朱印 + 双分隔线 */
export default function Masthead({ kicker, title, sub }: Props) {
  const { effects, toggleEffects, theme, toggleTheme } = useMotion();
  return (
    <header className="masthead">
      <div className="masthead-mist-wrap" aria-hidden="true">
      <svg
        className="masthead-mist"
        viewBox="0 0 400 140"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="mist-far"
          d="M0,118 C40,96 64,104 92,84 C118,66 138,78 164,60 C190,44 214,70 244,58 C276,46 300,72 330,64 C356,58 380,84 400,80 L400,140 L0,140 Z"
        />
        <path
          className="mist-mid"
          d="M0,132 C30,116 58,122 86,106 C112,92 136,104 160,92 C188,78 212,98 240,88 C270,78 292,96 322,90 C350,84 376,104 400,98 L400,140 L0,140 Z"
        />
        <path
          className="mist-near"
          d="M0,140 C40,128 70,134 100,124 C132,114 156,126 188,118 C222,110 244,122 280,116 C312,110 344,124 372,120 C384,118 392,126 400,124 L400,140 L0,140 Z"
        />
      </svg>
      </div>
      <div className="masthead-bar">
        <span>
          <span className="bar-en">THE WORLD HISTORY SCROLL</span>
          <span className="dot">·</span>
          世界历史长卷
        </span>
        <span className="masthead-bar-right">
          <button
            type="button"
            className="theme-toggle"
            aria-label={theme === 'dark' ? '切换到日间模式' : '切换到夜间模式'}
            title={theme === 'dark' ? '日间模式' : '夜间模式'}
            aria-pressed={theme === 'dark'}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`fx-toggle${effects ? ' is-on' : ''}`}
            aria-pressed={effects}
            title={effects ? '当前：动效开启（点击关闭）' : '当前：动效关闭（点击开启）'}
            onClick={toggleEffects}
          >
            <i aria-hidden="true" />
            动效{effects ? '开' : '关'}
          </button>
          <span>{formatDateShort(new Date())}</span>
        </span>
      </div>
      <div className="masthead-main">
        <div style={{ minWidth: 0 }}>
          <div className="masthead-kicker">{kicker}</div>
          <h1 className="wordmark">{splitChars(title, { i: 0 })}</h1>
          {sub ? <div className="masthead-sub">{sub}</div> : null}
        </div>
        <div className="seal-badge seal-long" aria-hidden="true">
          <span>世</span>
          <span>界</span>
          <span>历</span>
          <span>史</span>
          <span>长</span>
          <span>卷</span>
        </div>
      </div>
      <div className="masthead-rule" />
    </header>
  );
}
