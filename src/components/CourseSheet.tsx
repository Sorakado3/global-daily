import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ArticleImage, FullArticle, Lane, Lesson, TermRef } from '../lib/data';
import { assetUrl, formatYear, loadArticle, summaryOf } from '../lib/data';
import type { Level } from '../lib/store';
import { useSpeech, type ScriptLine } from '../lib/speech';
import { hexToRgba } from '../lib/color';
import { useReveal } from '../hooks/useReveal';
import { useDoubleRead } from '../lib/useDoubleRead';
import CivMotif from './CivMotif';
import ReadBar from './ReadBar';
import { fxMeta, lessonFx } from '../lib/civFx';
import { splitTerms } from '../lib/terms';
import './sheet-motion.css';

const READ_RATES = [0.8, 1, 1.25];

type FullState = FullArticle | 'loading' | 'error' | null;

/** 句子切分：保留句末标点与其后的收尾引号 */
function splitSentences(text: string): string[] {
  const m = text.match(/[^。！？!?]+[。！？!?]+[”’」』）)\]]*|[^。！？!?]+$/g);
  return m ? m.map((s) => s.trim()).filter(Boolean) : [text];
}

/** 把一大段拆成 2–4 句的小段（每段约 130 字内），避免手机上整屏都是字 */
function paragraphsOf(text: string, maxLen = 130): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const sentences: string[] = [];
  for (const s of splitSentences(clean)) {
    if (s.length <= maxLen * 1.5) {
      sentences.push(s);
      continue;
    }
    // 单句过长：先按分号断，仍过长再按逗号贪心切
    for (const semi of s.match(/[^；;]+[；;]?/g) || [s]) {
      if (semi.length <= maxLen * 1.5) {
        sentences.push(semi);
        continue;
      }
      let buf = '';
      for (const seg of semi.match(/[^，,]+[，,]?/g) || [semi]) {
        if (buf && buf.length + seg.length > maxLen) {
          sentences.push(buf);
          buf = seg;
        } else buf += seg;
      }
      if (buf) sentences.push(buf);
    }
  }
  const out: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && cur.length + s.length > maxLen) {
      out.push(cur);
      cur = s;
    } else cur += s;
  }
  if (cur) out.push(cur);
  if (
    out.length > 1 &&
    out[out.length - 1].length < 28 &&
    out[out.length - 2].length + out[out.length - 1].length <= maxLen * 1.4
  ) {
    out[out.length - 2] += out[out.length - 1];
    out.pop();
  }
  return out;
}

type SummaryNode = { kind: 'h'; text: string } | { kind: 'p'; id: string; text: string };

/** 进阶版长文按行拆成标题与段落：短行且不带句末标点的视为小标题并加粗，长段落自动拆段 */
function summaryNodesOf(text: string): SummaryNode[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const nodes: SummaryNode[] = [];
  if (lines.length <= 1) {
    paragraphsOf(lines[0] ?? '').forEach((p, i) => nodes.push({ kind: 'p', id: `h${i}`, text: p }));
    return nodes;
  }
  let pi = 0;
  for (const line of lines) {
    const isHeading = line.length <= 34 && !/[。！？；，、：.!?;,:]["”’」）)]*$/.test(line);
    if (isHeading) {
      nodes.push({ kind: 'h', text: line });
      continue;
    }
    paragraphsOf(line).forEach((p) => {
      nodes.push({ kind: 'p', id: `h${pi}`, text: p });
      pi += 1;
    });
  }
  return nodes;
}

/** 完整版插图：进入视口时 reveal（scale + 去模糊），图注带 Fig. 编号 */
function ArticleFigure({ img, course, no }: { img: ArticleImage; course: Lesson; no: number }) {
  const { ref, cls } = useReveal<HTMLElement>();
  const raw = img.src ?? img.dataUrl ?? img.url;
  if (!raw) return null;
  return (
    <figure ref={ref} className={`article-figure article-figure-inline reveal ${cls}`}>
      <div className="article-img-wrap">
        <img src={assetUrl(raw)} alt={img.caption || course.title} loading="lazy" decoding="async" />
      </div>
      {(img.caption || img.credit) && (
        <figcaption>
          <span className="fig-no">Fig. {no}</span>
          {img.caption}
          {img.credit && <span className="img-credit"> · {img.credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}

/** 正文里的实时索引：把术语包成蓝色下划线按钮；点术语不触发段落朗读 */
function TermText({
  text,
  terms,
  onOpen,
}: {
  text: string;
  terms: TermRef[];
  onOpen: (t: TermRef) => void;
}) {
  if (!terms.length) return <>{text}</>;
  const parts = splitTerms(text, terms);
  return (
    <>
      {parts.map((part, i) =>
        part.term ? (
          <button
            key={i}
            type="button"
            className={`term-link${(part.term as TermRef).img || typeof (part.term as TermRef).fig === 'number' ? ' has-pic' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(part.term as TermRef);
            }}
          >
            {part.text}
          </button>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/** 实时索引弹层：点术语 → 弹出该术语对应的配图（手机上是底部/居中卡片） */
function TermPopup({
  term,
  img,
  no,
  custom,
  real,
  onClose,
}: {
  term: TermRef;
  img: ArticleImage | null;
  no: number;
  /** true = 术语专属插图（不是课文 Fig.） */
  custom?: boolean;
  /** true = 实拍图 */
  real?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const raw = img ? (img.src ?? img.dataUrl ?? img.url) : undefined;
  if (!raw && !term.note) return null;
  const kicker = real
    ? '实时索引 · 实物图'
    : custom
      ? '实时索引 · 术语图解'
      : raw
        ? `实时索引 · Fig. ${no}`
        : '实时索引 · 术语注释';
  return createPortal(
    <div
      className="term-pop-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`term-pop${raw ? '' : ' is-note'}`} role="dialog" aria-modal="true" aria-label={`${term.term} · 术语`}>
        <div className="term-pop-head">
          <div>
            <div className="term-pop-kicker">{kicker}</div>
            <div className="term-pop-term">{term.term}</div>
          </div>
          <button type="button" className="term-pop-close" aria-label="关闭" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {term.note && <p className="term-pop-note">{term.note}</p>}
        {raw && img && (
          <>
            <div className="term-pop-img">
              <img src={assetUrl(raw)} alt={img.caption || term.term} loading="lazy" decoding="async" />
            </div>
            {(img.caption || img.credit) && (
              <p className="term-pop-cap">
                {img.caption && (
                  <>
                    {!custom && !real && <span className="fig-no">Fig. {no}</span>}
                    {img.caption}
                  </>
                )}
                {img.credit && <span className="term-pop-credit"> · {img.credit}</span>}
              </p>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

interface Props {
  course: Lesson;
  /** 展示编号「第 N 课」：由时间线按年份实时计算；文件与记录仍用稳定的 course.lesson */
  lessonNo?: number;
  lane: Lane;
  learned: boolean;
  fav: boolean;
  level: Level;
  onLevelChange: (l: Level) => void;
  onToggleLearned: () => void;
  onToggleFav: () => void;
  onClose: () => void;
  prev: Lesson | null;
  next: Lesson | null;
  onNavigate: (l: Lesson) => void;
  /** 关闭动画进行中：由父组件延迟卸载 */
  closing?: boolean;
}

export default function CourseSheet({
  course,
  lessonNo,
  lane,
  learned,
  fav,
  level,
  onLevelChange,
  onToggleLearned,
  onToggleFav,
  onClose,
  prev,
  next,
  onNavigate,
  closing = false,
}: Props) {
  const [full, setFull] = useState<FullState>(null);
  const [fullOpen, setFullOpen] = useState(false);
  const [miniOn, setMiniOn] = useState(false);
  const [stamped, setStamped] = useState(false);
  const [rate, setRate] = useState(1);
  const [termPop, setTermPop] = useState<{ term: TermRef; img: ArticleImage | null; no: number; custom?: boolean; real?: boolean } | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const headRef = useRef<HTMLElement | null>(null);
  const progressRef = useRef<HTMLSpanElement | null>(null);
  const miniOnRef = useRef(false);
  const userScrollUntil = useRef(0);
  const autoScrollUntil = useRef(0);
  miniOnRef.current = miniOn;
  const lastId = useRef(course.id);
  const learnedRef = useRef(learned);
  const shownNo = lessonNo ?? course.lesson;

  /** 切课方向：从上一课点过来 = 内容从右进；从下一课点过来 = 从左进 */
  const dir: 'next' | 'prev' | null =
    lastId.current === course.id
      ? null
      : prev && prev.id === lastId.current
        ? 'next'
        : next && next.id === lastId.current
          ? 'prev'
          : null;

  useEffect(() => {
    lastId.current = course.id;
  }, [course.id]);

  useEffect(() => {
    setFull(null);
    setFullOpen(false);
    setTermPop(null);
    sheetRef.current?.scrollTo(0, 0);
  }, [course.id]);

  useEffect(() => {
    setTermPop(null);
  }, [fullOpen, level]);

  // 滚动到正文后，顶部浮出「课名细条」；同时更新抽屉内阅读进度，并区分用户滚动与自动跟随滚动
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      // 细条只在封面标题完全滚出视野后浮出，避免和正文标题叠在一起
      const head = headRef.current;
      const on = !!head && head.getBoundingClientRect().bottom < el.getBoundingClientRect().top + 64;
      setMiniOn((v) => (v === on ? v : on));
      const max = el.scrollHeight - el.clientHeight;
      const pr = progressRef.current;
      if (pr) {
        const p = max > 8 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 0;
        pr.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      const now = performance.now();
      if (now > autoScrollUntil.current) userScrollUntil.current = now + 2400;
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    const onUserIntent = () => {
      userScrollUntil.current = performance.now() + 2400;
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('wheel', onUserIntent, { passive: true });
    el.addEventListener('touchstart', onUserIntent, { passive: true });
    apply();
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onUserIntent);
      el.removeEventListener('touchstart', onUserIntent);
    };
  }, [fullOpen, level, full]);

  // 标记为已掌握时盖一次章（只在从未掌握 → 已掌握时播）
  useEffect(() => {
    if (learnedRef.current === learned) return;
    learnedRef.current = learned;
    if (!learned) return;
    setStamped(true);
    const t = window.setTimeout(() => setStamped(false), 760);
    return () => window.clearTimeout(t);
  }, [learned]);

  const headline = summaryOf(course, level);
  const summaryNodes = summaryNodesOf(headline);
  /** 图片按 after（0 起的块序号）插到对应段落之后；未指定则均匀分布 */
  const placedImages: Record<number, { img: ArticleImage; idx: number }[]> = {};
  if (full && full !== 'loading' && full !== 'error' && full.images?.length) {
    const n = full.blocks.length;
    full.images.forEach((img, idx) => {
      if (!(img.src ?? img.dataUrl ?? img.url)) return;
      let pos =
        typeof img.after === 'number'
          ? Math.round(img.after)
          : Math.round(((idx + 1) * n) / (full.images.length + 1)) - 1;
      pos = Math.max(0, Math.min(n - 1, pos));
      (placedImages[pos] ??= []).push({ img, idx });
    });
  }
  /** Fig. 编号按正文出现顺序，而不是数据顺序 */
  const figureNo = new Map<number, number>();
  {
    let n = 0;
    Object.keys(placedImages)
      .map(Number)
      .sort((a, b) => a - b)
      .forEach((pos) => {
        placedImages[pos].forEach(({ idx }) => figureNo.set(idx, (n += 1)));
      });
  }
  /** 展示图号 → 图片，供实时索引按术语直接弹出对应的 Fig. */
  const figByNo: Record<number, ArticleImage> = {};
  if (full && full !== 'loading' && full !== 'error' && full.images?.length) {
    figureNo.forEach((no, idx) => {
      const img = full.images[idx];
      if (img && (img.src ?? img.dataUrl ?? img.url)) figByNo[no] = img;
    });
  }
  const artTerms: TermRef[] =
    full && full !== 'loading' && full !== 'error' && full.terms?.length
      ? full.terms.filter(
          (t) =>
            !!t &&
            !!t.term &&
            (!!t.img || (typeof t.fig === 'number' && !!figByNo[t.fig]) || !!t.note) &&
            (full.blocks.some((b) => b.p.includes(t.term) || b.h.includes(t.term)) ||
              !!full.thought?.includes(t.term)),
        )
      : [];
  const openTerm = (t: TermRef) => {
    // 术语专属插图优先（用户要求：每个术语配一张对应的图，不借用课文总图）
    if (t.img) {
      setTermPop({
        term: t,
        img: { src: t.img, caption: t.caption, credit: t.credit ?? '原创示意图 · 世界历史长卷' },
        no: 0,
        custom: !t.real,
        real: !!t.real,
      });
      return;
    }
    if (typeof t.fig === 'number' && figByNo[t.fig]) {
      setTermPop({ term: t, img: figByNo[t.fig], no: t.fig });
      return;
    }
    // 只有注释的术语（人物、地名、古物、方法等）：弹层只显示解释，不配图
    if (t.note) setTermPop({ term: t, img: null, no: 0 });
  };
  const fullReady = fullOpen && full && full !== 'loading' && full !== 'error' ? full : null;

  // 按「段」切分朗读文本：双击任意段落可从该段开始读，浮动条上一句/下一句也按段走
  const lines: ScriptLine[] = [];
  if (fullReady) {
    fullReady.blocks.forEach((b, i) => {
      paragraphsOf(b.p).forEach((para, pi) => {
        lines.push({ id: `b${i}-p${pi}`, text: pi === 0 ? `${b.h}。${para}` : para });
      });
    });
    if (fullReady.thought) lines.push({ id: 'thought', text: `课后思考。${fullReady.thought}` });
  } else {
    let heading: string | undefined;
    summaryNodes.forEach((node) => {
      if (node.kind === 'h') {
        heading = node.text;
        return;
      }
      lines.push({ id: node.id, text: heading ? `${heading}。${node.text}` : node.text });
      heading = undefined;
    });
  }

  // 朗读进度按「课 + 难度 + 是否完整版」分别记住；下次打开同一篇可续读
  const speech = useSpeech(lines, rate, `${course.lesson}:${level}:${fullReady ? 'full' : 'short'}`);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  // 双击段落/标题才从句首开始朗读；单击留给选字、复制和点击术语，避免误触
  const resolveReadable = (target: EventTarget | null): string | null => {
    const el = (target as Element | null)?.closest?.('.readable') as HTMLElement | null;
    const raw = el?.dataset.line;
    if (!raw) return null;
    return raw.endsWith('-h') ? `${raw.slice(0, -2)}-p0` : raw;
  };
  const doubleRead = useDoubleRead(resolveReadable, (id) => {
    const at = lines.findIndex((l) => l.id === id);
    if (at >= 0) speech.playFrom(at);
  });

  const changeRate = (r: number) => {
    setRate(r);
    speech.restartCurrent();
  };

  // 自动跟随当前朗读段落：只有当段落离开「可视安全区」时才做最小幅度的滚动；
  // 安全区已避开顶部细条与底部朗读条，绝不把当前段落居中来跳走。
  useEffect(() => {
    if (!speech.session) return;
    const line = linesRef.current[speech.idx];
    if (!line) return;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const el = sheet.querySelector<HTMLElement>(`[data-line="${line.id}"]`);
    if (!el) return;
    const now = performance.now();
    if (now < userScrollUntil.current) return; // 用户在滚动/刚点完别处，不抢
    const sr = sheet.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const bar = document.querySelector<HTMLElement>('.read-bar');
    const barH = bar ? bar.getBoundingClientRect().height : 0;
    const safeTop = sr.top + (miniOnRef.current ? 62 : 20) + 12;
    const safeBottom = sr.bottom - (barH > 0 ? barH + 26 : 26);
    let delta = 0;
    if (er.top < safeTop) delta = er.top - safeTop - 10;
    else if (er.bottom > safeBottom) delta = er.bottom - safeBottom + 10;
    if (delta === 0) return;
    if (Math.abs(delta) < 4) return;
    autoScrollUntil.current = performance.now() + 700;
    sheet.scrollTo({ top: Math.max(0, sheet.scrollTop + delta), behavior: 'smooth' });
  }, [speech.idx, speech.session]);

  const requestClose = () => {
    if (closing) return;
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, closing]);

  const toggleFull = async () => {
    if (fullOpen) {
      speech.stop();
      setFullOpen(false);
      return;
    }
    setFullOpen(true);
    if (full === null) {
      setFull('loading');
      try {
        const article = await loadArticle(course.lesson);
        if (article) setFull(article);
        else setFull('error');
      } catch {
        setFull('error');
      }
    }
  };

  const activeId = speech.session ? lines[Math.min(speech.idx, lines.length - 1)]?.id : undefined;
  const speakBlock = activeId && activeId.startsWith('b') ? Number(activeId.split('-')[0].slice(1)) : -1;
  const speakThought = activeId === 'thought';
  const isReading = (id: string) => activeId === id;
  const curLineText = lines[Math.min(speech.idx, Math.max(0, lines.length - 1))]?.text ?? '';

  const fx = fxMeta(lessonFx(course));

  const cssVars = {
    '--lane': lane.color,
    '--lane-soft': hexToRgba(lane.color, 0.13),
    '--lane-ring': hexToRgba(lane.color, 0.28),
    '--fx': fx.accent,
    '--fx-soft': fx.soft,
    '--fx-deep': fx.deep,
  } as React.CSSProperties;

  return (
    <div
      className={`sheet-backdrop is-motion${closing ? ' is-closing' : ''}`}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <section
        ref={sheetRef}
        className={`sheet is-motion${closing ? ' is-closing' : ''}${speech.session ? ' has-readbar' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={course.title}
        data-fx={fx.key}
        style={cssVars}
        onDoubleClick={doubleRead.onDoubleClick}
        onPointerDown={doubleRead.onPointerDown}
        onPointerUp={doubleRead.onPointerUp}
        onPointerCancel={doubleRead.onPointerCancel}
      >
        <div className="sheet-grab" aria-hidden="true">
          <i />
        </div>
        <div className="sheet-progress" aria-hidden="true">
          <span ref={progressRef} />
        </div>
        <div className={`sheet-inner${dir ? ` is-from-${dir}` : ''}`} key={course.id}>
          <div className={`sheet-mini${miniOn ? ' is-on' : ''}`} aria-hidden="true">
            <span className="sheet-mini-title">{course.title}</span>
          </div>
          <div className="sheet-sticky-close">
            <button type="button" className="sheet-close" aria-label="关闭" onClick={requestClose}>
              <X size={18} />
            </button>
          </div>
          <header className="sheet-head" ref={headRef}>
            <span className="sheet-band" aria-hidden="true" />
            <CivMotif fx={fx.key} className="sheet-motif" />
            <div className="sheet-meta">
              <span className="lesson-num">第 {shownNo} 课</span>
              <span className="lesson-year">{formatYear(course.year)}</span>
              <span className="lane-pill">{lane.label.replace(/\s/g, '')}</span>
              <span className="sheet-fx-tag">{fx.label}</span>
            </div>
            <div className="sheet-head-row">
              <h2 className="sheet-title">{course.title}</h2>
            </div>
            <div className="sheet-tools">
              <div className="seg" role="tablist" aria-label="阅读难度">
                <button
                  type="button"
                  className={level === 'intro' ? 'is-active' : ''}
                  onClick={() => onLevelChange('intro')}
                >
                  入门版
                </button>
                <button
                  type="button"
                  className={level === 'advanced' ? 'is-active' : ''}
                  onClick={() => onLevelChange('advanced')}
                >
                  进阶版
                </button>
              </div>
              <span className="level-hint">
                {level === 'intro' ? '3 分钟读懂' : '深度长文 · 约 6 分钟'}
              </span>
              <span className="spacer" />
              <button
                type="button"
                className={`icon-btn fav-toggle${fav ? ' is-on' : ''}`}
                aria-label={fav ? '取消收藏' : '收藏'}
                aria-pressed={fav}
                onClick={onToggleFav}
              >
                <Star size={17} fill={fav ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                className={`icon-btn speak-btn${speech.playing ? ' is-playing' : ''}`}
                aria-label={speech.playing ? '暂停朗读' : speech.session ? '继续朗读' : '朗读本课，双击正文任意段落可从那里开始'}
                title={speech.playing ? '暂停朗读' : '朗读本课'}
                onClick={speech.toggle}
              >
                {speech.playing ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
            </div>
          </header>

          <div key={`${course.id}-${level}`} className="sheet-summary fade-anim">
            {summaryNodes.map((node, i) =>
              node.kind === 'h' ? (
                <h4 className="sum-h" key={`h-${i}`}>
                  {node.text}
                </h4>
              ) : (
                <p
                  key={node.id}
                  data-line={node.id}
                  className={`readable${isReading(node.id) ? ' is-speaking' : ''}`}
                >
                  {node.text}
                </p>
              ),
            )}
          </div>

          {course.dimensions.length > 0 && (
            <div className="sheet-tags">
              {course.dimensions.map((d) => (
                <span className="tag" key={d}>
                  {d}
                </span>
              ))}
            </div>
          )}

          <button
            type="button"
            className={`full-toggle${fullOpen ? ' is-open' : ''}`}
            aria-expanded={fullOpen}
            onClick={toggleFull}
          >
            <b>
              完整版
              <span>深入一层的长文阅读</span>
            </b>
            <span className="chev">
              <ChevronDown size={17} />
            </span>
          </button>

          {fullOpen && (
            <div className="full-article fade-anim">
              {full === 'loading' && (
                <div className="full-loading" aria-label="正在载入完整版">
                  <div className="skeleton" style={{ height: 14, width: '32%' }} />
                  <div className="skeleton" style={{ height: 12 }} />
                  <div className="skeleton" style={{ height: 12 }} />
                  <div className="skeleton" style={{ height: 12, width: '72%' }} />
                </div>
              )}
              {full === 'error' && (
                <div className="full-empty">完整版暂时没有收录这篇，先读入门版吧。</div>
              )}
              {full && full !== 'loading' && full !== 'error' && (
                <>
                  <div className="full-kicker">THE FULL STORY · {course.title}</div>
                  {artTerms.length > 0 && (
                    <div className="term-hint">
                      <span className="term-hint-sample">蓝色术语</span>是实时索引：<span className="term-hint-sample">虚线</span>带配图，实线只有注释
                    </div>
                  )}
                  {full.blocks.map((b, i) => (
                    <Fragment key={`${course.id}-b${i}`}>
                      <div
                        className={`full-block${speakBlock === i ? ' is-speaking' : ''}`}
                      >
                        <h4 data-line={`b${i}-h`} className="readable">
                          <TermText text={b.h} terms={artTerms} onOpen={openTerm} />
                        </h4>
                        {paragraphsOf(b.p).map((para, pi) => {
                          const lid = `b${i}-p${pi}`;
                          return (
                            <p
                              key={pi}
                              data-line={lid}
                              className={`readable${i === 0 && pi === 0 ? ' dropcap' : ''}${isReading(lid) ? ' is-speaking' : ''}`}
                            >
                              <TermText text={para} terms={artTerms} onOpen={openTerm} />
                            </p>
                          );
                        })}
                      </div>
                      {(placedImages[i] ?? []).map(({ img, idx }) => (
                        <ArticleFigure
                          key={`${course.id}-fig-${idx}`}
                          img={img}
                          course={course}
                          no={figureNo.get(idx) ?? idx + 1}
                        />
                      ))}
                    </Fragment>
                  ))}
                  {full.thought && (
                    <div className={`thought-box${speakThought ? ' is-speaking' : ''}`}>
                      <span className="eyebrow">课后思考</span>
                      <p
                        data-line="thought"
                        className={`readable${isReading('thought') ? ' is-speaking' : ''}`}
                      >
                        <TermText text={full.thought} terms={artTerms} onOpen={openTerm} />
                      </p>
                    </div>
                  )}
                  {full.books && full.books.length > 0 && (
                    <div className="book-box">
                      <span className="eyebrow">延伸阅读 · 想深入可以读这些</span>
                      <ul className="book-list">
                        {full.books.map((b, i) => (
                          <li className="book-item" key={`${course.id}-book-${i}`}>
                            <div className="book-head">
                              {b.level && <span className="book-level">{b.level}</span>}
                              <b className="book-title">《{b.title}》</b>
                              {b.author && <span className="book-author">{b.author}</span>}
                            </div>
                            {b.note && <p className="book-note">{b.note}</p>}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {full.sources && full.sources.length > 0 && (
                    <div className="source-box">
                      <span className="eyebrow">参考资料与出处</span>
                      <ul className="source-list">
                        {full.sources.map((src, i) => (
                          <li key={`${course.id}-src-${i}`}>
                            {src.url ? (
                              <a href={src.url} target="_blank" rel="noopener noreferrer">
                                {src.title}
                              </a>
                            ) : (
                              src.title
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="sheet-foot">
          <div className="sheet-actions">
            <button
              type="button"
              className={`btn btn-learn ${learned ? 'btn-outline' : 'btn-seal'}${stamped ? ' is-stamped' : ''}`}
              aria-pressed={learned}
              onClick={onToggleLearned}
            >
              {learned ? '已掌握 · 点击取消' : '标记为已掌握'}
            </button>
          </div>

          <div className="sheet-nav">
            <button
              type="button"
              disabled={!prev}
              onClick={() => prev && onNavigate(prev)}
            >
              <ChevronLeft size={15} />
              <span className="ellipsis">{prev ? `上一课 · ${prev.title}` : '已是第一课'}</span>
            </button>
            <button
              type="button"
              disabled={!next}
              onClick={() => next && onNavigate(next)}
            >
              <span className="ellipsis">{next ? `下一课 · ${next.title}` : '已是最后一课'}</span>
              <ChevronRight size={15} />
            </button>
          </div>
          </div>
        </div>
      </section>
      {termPop && (
        <TermPopup
          term={termPop.term}
          img={termPop.img}
          no={termPop.no}
          custom={termPop.custom}
          real={termPop.real}
          onClose={() => setTermPop(null)}
        />
      )}
      {speech.session && (
        <ReadBar
          place="sheet"
          playing={speech.playing}
          idx={speech.idx}
          total={lines.length}
          lineText={curLineText}
          unit="段"
          onToggle={speech.toggle}
          onPrev={speech.prev}
          onNext={speech.next}
          onStop={speech.stop}
          rates={{ value: rate, onChange: changeRate }}
          voice={{ value: speech.voiceId, onChange: speech.changeVoice, note: speech.voiceNote, online: { enabled: speech.onlineEnabled, onClick: speech.toggleOnline } }}
        />
      )}
    </div>
  );
}
