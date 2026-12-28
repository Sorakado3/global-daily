import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Star,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { FullArticle, Lane, Lesson } from '../lib/data';
import { assetUrl, formatYear, loadArticle, summaryOf } from '../lib/data';
import type { Level } from '../lib/store';
import { useSpeech, type ScriptLine } from '../lib/speech';
import { hexToRgba } from '../lib/color';
import CivMotif from './CivMotif';
import { fxMeta, lessonFx } from '../lib/civFx';
import './sheet-motion.css';

type FullState = FullArticle | 'loading' | 'error' | null;

interface Props {
  course: Lesson;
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

  useEffect(() => {
    setFull(null);
    setFullOpen(false);
  }, [course.id]);

  const headline = summaryOf(course, level);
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
        <div className="sheet-inner" key={course.id}>
          <div className="sheet-sticky-close">
            <button type="button" className="sheet-close" aria-label="关闭" onClick={requestClose}>
              <X size={18} />
            </button>
          </div>
          <header className="sheet-head">
            <CivMotif fx={fx.key} className="sheet-motif" />
            <div className="sheet-meta">
              <span className="lesson-num">第 {course.lesson} 课</span>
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

          <p key={`${course.id}-${level}`} className="sheet-summary fade-anim">
            {headline}
          </p>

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
                    <div
                      key={`${course.id}-b${i}`}
                      className={`full-block${speakBlock === i ? ' is-speaking' : ''}`}
                    >
                      <h4>{b.h}</h4>
                      <p className={i === 0 ? 'dropcap' : undefined}>{b.p}</p>
                    </div>
                  ))}
                  {full.images.length > 0 && (
                    <div className="full-images">
                      {full.images.map((img, i) => {
                        const raw = img.src ?? img.dataUrl ?? img.url;
                        if (!raw) return null;
                        return (
                          <figure className="article-figure" key={i}>
                            <div className="article-img-wrap">
                              <img
                                src={assetUrl(raw)}
                                alt={img.caption || course.title}
                                loading="lazy"
                                decoding="async"
                              />
                            </div>
                            {(img.caption || img.credit) && (
                              <figcaption>
                                {img.caption}
                                {img.credit && <span className="img-credit"> · {img.credit}</span>}
                              </figcaption>
                            )}
                          </figure>
                        );
                      })}
                    </div>
                  )}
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

          <div className="sheet-actions">
            <button
              type="button"
              className={`btn btn-learn ${learned ? 'btn-outline' : 'btn-seal'}`}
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
      </section>
    </div>
  );
}
