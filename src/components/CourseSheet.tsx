import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ArticleImage, FullArticle, Lane, Lesson } from '../lib/data';
import { assetUrl, formatYear, loadArticle, summaryOf } from '../lib/data';
import type { Level } from '../lib/store';
import { useSpeech, type ScriptLine } from '../lib/speech';
import { hexToRgba } from '../lib/color';
import { useReveal } from '../hooks/useReveal';
import CivMotif from './CivMotif';
import { fxMeta, lessonFx } from '../lib/civFx';
import './sheet-motion.css';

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

/** 进阶版长文按行渲染：短行且不带句末标点的视为小标题并加粗，长段落自动拆段 */
function SummaryText({ text }: { text: string }) {
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length <= 1) {
    return (
      <>
        {paragraphsOf(lines[0] ?? '').map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </>
    );
  }
  return (
    <>
      {lines.map((line, i) => {
        const isHeading =
          line.length <= 34 && !/[。！？；，、：.!?;,:]["”’」）)]*$/.test(line);
        return isHeading ? (
          <h4 className="sum-h" key={i}>{line}</h4>
        ) : (
          paragraphsOf(line).map((p, j) => <p key={`${i}-${j}`}>{p}</p>)
        );
      })}
    </>
  );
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
  const sheetRef = useRef<HTMLElement | null>(null);
  const headRef = useRef<HTMLElement | null>(null);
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
    sheetRef.current?.scrollTo(0, 0);
  }, [course.id]);

  // 滚动到正文后，顶部浮出「课名细条」
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const onScroll = () => {
      // 细条只在封面标题完全滚出视野后浮出，避免和正文标题叠在一起
      const head = headRef.current;
      const on = !!head && head.getBoundingClientRect().bottom < el.getBoundingClientRect().top + 64;
      setMiniOn((v) => (v === on ? v : on));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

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
  const lines: ScriptLine[] = fullOpen && full && full !== 'loading' && full !== 'error'
    ? [
        ...full.blocks.map((b, i) => ({ id: `b${i}`, text: `${b.h}。${b.p}` })),
        { id: 'thought', text: `课后思考。${full.thought}` },
      ]
    : [{ id: 's', text: `${course.title}。${headline}` }];

  const speech = useSpeech(lines, 1);

  useEffect(() => {
    speech.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course.id, level, fullOpen, full]);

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

  const speakingId = speech.playing ? lines[speech.idx]?.id : undefined;
  const speakBlock = speakingId && speakingId.startsWith('b') ? Number(speakingId.slice(1)) : -1;
  const speakThought = speakingId === 'thought';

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
        className={`sheet is-motion${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={course.title}
        data-fx={fx.key}
        style={cssVars}
      >
        <div className="sheet-grab" aria-hidden="true">
          <i />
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
                aria-label={speech.playing ? '停止朗读' : '朗读本课'}
                onClick={speech.toggle}
              >
                {speech.playing ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
            </div>
          </header>

          <div key={`${course.id}-${level}`} className="sheet-summary fade-anim">
            <SummaryText text={headline} />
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
                  {full.blocks.map((b, i) => (
                    <Fragment key={`${course.id}-b${i}`}>
                      <div
                        className={`full-block${speakBlock === i ? ' is-speaking' : ''}`}
                      >
                        <h4>{b.h}</h4>
                        {paragraphsOf(b.p).map((para, pi) => (
                          <p key={pi} className={i === 0 && pi === 0 ? 'dropcap' : undefined}>
                            {para}
                          </p>
                        ))}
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
                      <p>{full.thought}</p>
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
    </div>
  );
}
