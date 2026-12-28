import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './quiz-motion.css';
import { useCountUp } from '../hooks/useCountUp';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Lightbulb,
  RotateCcw,
  X,
} from 'lucide-react';
import Masthead from '../components/Masthead';
import CivMotif from '../components/CivMotif';
import type { Lesson, TimelineData } from '../lib/data';
import { displayNoOf } from '../lib/data';
import { loadWrong, saveWrong, type WrongItem } from '../lib/store';
import { fxMeta, lessonFx } from '../lib/civFx';

const LETTERS = ['A', 'B', 'C', 'D'];
type Mode = 'learned' | 'all';
type View = 'quiz' | 'wrong';

const RING_R = 52;
const RING_C = Math.round(2 * Math.PI * RING_R * 100) / 100;

/** 关闭动效或系统减少动效：直接落到最终静态态 */
function stillMotion(): boolean {
  if (document.documentElement.getAttribute('data-fx') === 'off') return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function RollNum({ value, duration, fromZero }: { value: number; duration?: number; fromZero?: boolean }) {
  return <>{useCountUp(value, duration ?? 640, fromZero ? 0 : undefined)}</>;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface QuizQ {
  id: string;
  question: string;
  options: string[];
  answer: number;
  explain: string;
  lessonId: string;
  lessonNo: number;
  lessonTitle: string;
}

function yearLabel(year: number): string {
  return year > 0 ? `公元前 ${year} 年` : year === 0 ? '公元 1 年' : `公元 ${1 - year} 年`;
}

function buildQuiz(lessons: Lesson[], learned: Set<string>, mode: Mode): QuizQ[] {
  if (lessons.length < 4) return [];
  const source = mode === 'learned' ? lessons.filter((l) => learned.has(l.id)) : lessons;
  const picked = shuffle(source).slice(0, 5);
  return picked.map((lesson, i) => {
    const displayNo = displayNoOf(lesson, lessons);
    const base = {
      id: `${lesson.id}:${i % 2}`,
      explain: `第 ${displayNo} 课：${lesson.summary}`,
      lessonId: lesson.id,
      lessonNo: displayNo,
      lessonTitle: lesson.title,
    };
    if (i % 2 === 0) {
      const years = [
        ...new Set([
          lesson.year,
          ...shuffle(lessons.filter((l) => l.year !== lesson.year)).map((l) => l.year),
        ]),
      ].slice(0, 4);
      const opts = shuffle(years);
      return {
        ...base,
        question: `「${lesson.title}」发生在哪一年？`,
        options: opts.map(yearLabel),
        answer: opts.indexOf(lesson.year),
      };
    }
    const distractors = shuffle(lessons.filter((l) => l.id !== lesson.id)).slice(0, 3);
    const opts = shuffle([lesson, ...distractors]);
    return {
      ...base,
      question: `「${yearLabel(lesson.year)}」对应的历史事件是？`,
      options: opts.map((l) => l.title),
      answer: opts.findIndex((l) => l.id === lesson.id),
    };
  });
}

interface Props {
  timeline: TimelineData;
  learned: Set<string>;
  onGoTimeline: () => void;
  onOpenLesson: (lessonId: string) => void;
}

/**
 * 独立的自测页：不打卡、不计入学习进度，只在想检验自己时打开。
 * 题目与解析全部来自编年卷已有的课程数据，不额外消耗 token。
 * 错题会收进本页的「错题本」，可一键跳回来源课，学会后手动移除。
 */
export default function QuizPage({ timeline, learned, onGoTimeline, onOpenLesson }: Props) {
  const lessons = timeline.lessons;
  const displayNoById = (id: string, fallback: number) => {
    const l = lessons.find((x) => x.id === id);
    return l ? displayNoOf(l, lessons) : fallback;
  };
  const learnedCount = lessons.filter((l) => learned.has(l.id)).length;
  const canLearned = learnedCount >= 5;
  const [view, setView] = useState<View>('quiz');
  const [mode, setMode] = useState<Mode>(() => (canLearned ? 'learned' : 'all'));
  const [started, setStarted] = useState(false);
  const [questions, setQuestions] = useState<QuizQ[]>(() => buildQuiz(lessons, learned, mode));
  const [qi, setQi] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const [done, setDone] = useState(false);
  const [wrong, setWrong] = useState<WrongItem[]>(() => loadWrong());
  const [leavingWrong, setLeavingWrong] = useState<string | null>(null);
  const wrongTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (wrongTimer.current) window.clearTimeout(wrongTimer.current);
    },
    [],
  );

  const availableCount = mode === 'learned' ? learnedCount : lessons.length;

  const start = (nextMode: Mode = mode) => {
    setMode(nextMode);
    setQuestions(buildQuiz(lessons, learned, nextMode));
    setQi(0);
    setPicked(null);
    setAnswers([]);
    setDone(false);
    setStarted(true);
    setView('quiz');
  };

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    setAnswers((prev) => {
      const next = [...prev];
      next[qi] = i;
      return next;
    });
  };

  const finish = () => {
    const now = Date.now();
    const additions: WrongItem[] = [];
    questions.forEach((qq, i) => {
      const pick = answers[i];
      if (typeof pick !== 'number' || pick === qq.answer) return;
      additions.push({
        id: qq.id,
        question: qq.question,
        options: qq.options,
        answer: qq.answer,
        picked: pick,
        explain: qq.explain,
        lessonId: qq.lessonId,
        lessonNo: qq.lessonNo,
        lessonTitle: qq.lessonTitle,
        addedAt: now,
      });
    });
    if (additions.length) {
      setWrong((prev) => {
        const map = new Map(prev.map((w) => [w.id, w]));
        additions.forEach((w) => {
          const old = map.get(w.id);
          map.set(w.id, old ? { ...w, addedAt: old.addedAt } : w);
        });
        return saveWrong([...map.values()]);
      });
    }
    setDone(true);
  };

  const next = () => {
    if (qi + 1 >= questions.length) {
      finish();
      return;
    }
    setQi(qi + 1);
    setPicked(null);
  };

  const commitRemoveWrong = (id: string) => {
    setWrong((prev) => saveWrong(prev.filter((w) => w.id !== id)));
  };

  // 先划掉（横线 reveal + 淡出），再真正移除；关闭动效时直接移除
  const removeWrong = (id: string) => {
    if (stillMotion()) {
      commitRemoveWrong(id);
      return;
    }
    if (leavingWrong) return;
    setLeavingWrong(id);
    if (wrongTimer.current) window.clearTimeout(wrongTimer.current);
    wrongTimer.current = window.setTimeout(() => {
      wrongTimer.current = null;
      setLeavingWrong(null);
      commitRemoveWrong(id);
    }, 430);
  };

  const q = questions[qi];
  const currentLesson = started && !done && q ? lessons.find((l) => l.id === q.lessonId) : undefined;
  const currentFx = currentLesson ? fxMeta(lessonFx(currentLesson)) : null;
  const currentFxStyle = currentFx
    ? ({
        '--fx': currentFx.accent,
        '--fx-soft': currentFx.soft,
        '--fx-deep': currentFx.deep,
      } as CSSProperties)
    : undefined;
  const score = questions.reduce((acc, qq, i) => acc + (answers[i] === qq.answer ? 1 : 0), 0);
  const wrongCount = questions.reduce(
    (acc, qq, i) => acc + (answers[i] !== null && answers[i] !== undefined && answers[i] !== qq.answer ? 1 : 0),
    0,
  );
  const pct = Math.round((score / Math.max(1, questions.length)) * 100);
  const allRight = questions.length > 0 && score === questions.length;
  const ringEnd = Math.round(RING_C * (1 - pct / 100) * 100) / 100;

  return (
    <div className="quiz-page">
      <Masthead
        kicker="SELF CHECK · 自测"
        title={
          <>
            知识<em>自测</em>
          </>
        }
        sub="不考试，也不记分——只是想确认一下的时候，来随手做几道。"
      />

      <div className="seg view-seg quiz-tabs" role="tablist" aria-label="自测视图">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'quiz'}
          className={view === 'quiz' ? 'is-active' : undefined}
          onClick={() => setView('quiz')}
        >
          做几道题
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'wrong'}
          className={view === 'wrong' ? 'is-active' : undefined}
          onClick={() => setView('wrong')}
        >
          错题本<small> {wrong.length}</small>
        </button>
      </div>

      {view === 'quiz' && (
        <section
          className={`paper-card quiz-card sheen${currentFx ? ' has-fx' : ''}`}
          aria-label="知识自测"
          data-fx={currentFx?.key}
          style={currentFxStyle}
        >
          {currentFx && (
            <svg className="quiz-band" viewBox="0 0 120 6" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <pattern id="quizBandPat" width="10" height="6" patternUnits="userSpaceOnUse">
                  <path d="M0 5.2 L5 0.8 L10 5.2" />
                </pattern>
              </defs>
              <rect className="quiz-band-bg" width="120" height="6" />
              <rect width="120" height="6" fill="url(#quizBandPat)" />
            </svg>
          )}
          {currentFx && <CivMotif fx={currentFx.key} className="quiz-motif" />}
          {!started && (
            <div className="quiz-intro">
              <div className="quiz-intro-mark" aria-hidden="true">
                <Lightbulb size={22} strokeWidth={1.8} />
              </div>
              <h2 className="quiz-intro-title">给自己出 5 道小题</h2>
              <p className="quiz-intro-note">
                题目只从编年卷的历史课里抽：给事件选年代，或给年代认事件。每题答完都有一句简短解析，
                分数只在这一次显示，不保存、不排名，也不算进学习进度。答错的题会收进错题本，可以点来源回看那一课。
              </p>

              <div className="quiz-mode-label">题目范围</div>
              <div className="chip-row no-bar quiz-mode-row" role="tablist" aria-label="题目范围">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'learned'}
                  className={`chip${mode === 'learned' ? ' is-seal is-active' : ''}`}
                  disabled={!canLearned}
                  title={canLearned ? undefined : '在编年卷里标记 5 课「已掌握」后解锁'}
                  onClick={() => setMode('learned')}
                >
                  只考学过的
                  <small> {learnedCount} 课</small>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'all'}
                  className={`chip${mode === 'all' ? ' is-seal is-active' : ''}`}
                  onClick={() => setMode('all')}
                >
                  全部随机
                  <small> {lessons.length} 课</small>
                </button>
              </div>
              {!canLearned && (
                <p className="quiz-hint">
                  在编年卷里标记 5 课「已掌握」后，可以只考自己学过的；现在先从全部课程里随机出题。
                </p>
              )}
              {canLearned && mode === 'learned' && (
                <p className="quiz-hint">从你标记为「已掌握」的 {learnedCount} 课里抽 5 题。</p>
              )}

              <div className="sheet-actions">
                <button
                  type="button"
                  className="btn btn-seal btn-block"
                  disabled={lessons.length < 4 || availableCount === 0}
                  onClick={() => start()}
                >
                  开始 5 题
                  <ArrowRight size={15} />
                </button>
              </div>
              <p className="quiz-footnote">
                不想测也没关系，编年卷和晚报里都没有被塞进任何题目。
              </p>
            </div>
          )}

          {started && !done && q && (
            <div className="fade-anim">
              <div className="quiz-progress">
                <span>
                  第 {qi + 1} / {questions.length} 题
                </span>
                <span className="quiz-dots" aria-hidden="true">
                  {questions.map((_, i) => (
                    <i key={i} className={i < qi ? 'is-done' : i === qi ? 'is-now' : undefined} />
                  ))}
                </span>
                {currentFx && <span className="quiz-fx-tag">{currentFx.label}</span>}
              </div>
              <h3 className="quiz-q">{q.question}</h3>
              <div className="quiz-options">
                {q.options.map((opt, i) => {
                  let cls = 'quiz-option';
                  if (picked !== null) {
                    if (i === q.answer) cls += ' is-right';
                    else if (i === picked) cls += ' is-wrong';
                  }
                  return (
                    <button
                      key={`${qi}-${i}`}
                      type="button"
                      className={cls}
                      style={{ '--oi': i } as CSSProperties}
                      disabled={picked !== null}
                      onClick={() => choose(i)}
                      onPointerDown={(e) => {
                        const el = e.currentTarget;
                        const rect = el.getBoundingClientRect();
                        el.style.setProperty('--tap-x', e.clientX - rect.left + 'px');
                        el.style.setProperty('--tap-y', e.clientY - rect.top + 'px');
                      }}
                    >
                      <span className="opt-letter">{LETTERS[i]}</span>
                      {opt}
                      <svg className="opt-draw" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                        <rect x="1.2" y="1.2" width="97.6" height="97.6" rx="7" pathLength={1} />
                      </svg>
                      {picked !== null && i === q.answer && (
                        <svg className="opt-check" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M5 12.6 L10 17.4 L19 7.4" pathLength={1} />
                        </svg>
                      )}
                    </button>
                  );
                })}
              </div>
              {picked !== null && (
                <div className="quiz-explain fade-anim">
                  <span className="explain-tag" aria-hidden="true">档案 · 解析</span>
                  <b>{picked === q.answer ? '答对了。' : '再记一下。'}</b>
                  {q.explain}
                </div>
              )}
              {picked !== null && (
                <div className="sheet-actions">
                  <button type="button" className="btn btn-primary btn-block" onClick={next}>
                    {qi + 1 >= questions.length ? '看结果' : '下一题'}
                  </button>
                </div>
              )}
            </div>
          )}

          {started && done && (
            <div className="fade-anim">
              <div className="quiz-result">
                <div
                  className="score-ring"
                  style={
                    {
                      '--pct': pct,
                      '--ring-c': RING_C,
                      '--ring-end': ringEnd,
                    } as CSSProperties
                  }
                >
                  <svg className="score-svg" viewBox="0 0 120 120" aria-hidden="true">
                    <circle className="score-track" cx="60" cy="60" r={RING_R} />
                    {score > 0 && <circle className="score-arc" cx="60" cy="60" r={RING_R} />}
                    {allRight && <circle className="score-gold" cx="60" cy="60" r="57" />}
                  </svg>
                  <b aria-label={score + ' / ' + questions.length}>
                    <RollNum value={score} fromZero duration={780} />
                    <small> / {questions.length}</small>
                  </b>
                  <i className="score-stamp" aria-hidden="true">阅</i>
                </div>
                <p className="weekend-lead">
                  {score === questions.length
                    ? '全对。读过的长卷都记在心里了。'
                    : score >= questions.length / 2
                      ? '答得不错，错的那几课回编年卷再翻一翻就好。'
                      : '没关系，去编年卷把这几课点开看看，想起来时再来。'}
                </p>
              </div>

              <div className="quiz-review">
                <div className="quiz-review-head">
                  <span className="eyebrow">REVIEW</span>
                  <h3>这次的 {questions.length} 道题</h3>
                </div>
                <ul className="review-list">
                  {questions.map((qq, i) => {
                    const pick = answers[i];
                    const ok = pick === qq.answer;
                    return (
                      <li
                        key={qq.id}
                        className={`review-item ${ok ? 'is-ok' : 'is-bad'}`}
                        style={{ '--ri': i } as CSSProperties}
                      >
                        <div className="review-top">
                          <span className="review-mark" aria-label={ok ? '答对' : '答错'}>
                            {ok ? <Check size={13} /> : <X size={13} />}
                          </span>
                          <p className="review-q">{qq.question}</p>
                        </div>
                        {!ok && (
                          <div className="review-answers">
                            <span className="is-wrong">
                              你的答案：{typeof pick === 'number' ? qq.options[pick] : '未作答'}
                            </span>
                            <span className="is-right">正确答案：{qq.options[qq.answer]}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          className="source-link"
                          onClick={() => onOpenLesson(qq.lessonId)}
                        >
                          第 {qq.lessonNo} 课 · {qq.lessonTitle}
                          <ChevronRight size={13} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="review-note">
                  {wrongCount > 0 ? (
                    <>
                      答错的 {wrongCount} 道题已放进错题本，学会了可以去划掉。
                      <button type="button" className="text-link" onClick={() => setView('wrong')}>
                        去错题本看看
                      </button>
                    </>
                  ) : (
                    '这次全对，没有新增错题。'
                  )}
                </p>
              </div>

              <div className="sheet-actions">
                <button type="button" className="btn btn-outline" onClick={() => start()}>
                  <RotateCcw size={15} />
                  再来一组
                </button>
                <button type="button" className="btn btn-primary" onClick={onGoTimeline}>
                  回编年卷
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {view === 'wrong' && (
        <section className="paper-card quiz-card sheen" aria-label="错题本">
          {wrong.length === 0 ? (
            <div className="quiz-intro">
              <div className="quiz-intro-mark is-jade" aria-hidden="true">
                <Check size={22} strokeWidth={2} />
              </div>
              <svg className="wrong-seal-art" viewBox="0 0 120 96" aria-hidden="true">
                <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="34" y="8" width="52" height="52" rx="9" strokeWidth="2.4" />
                  <rect x="40" y="14" width="40" height="40" rx="5" strokeWidth="1" opacity="0.55" />
                  <path d="M48 35 L57 44 L73 24" strokeWidth="2.8" />
                  <path d="M16 78 H104" strokeWidth="1.2" opacity="0.45" />
                  <path d="M24 86 H96" strokeWidth="1.2" opacity="0.28" />
                  <circle cx="92" cy="74" r="3.2" strokeWidth="1.4" opacity="0.6" />
                </g>
              </svg>
              <h2 className="quiz-intro-title">错题本还是空的</h2>
              <p className="quiz-intro-note">
                做错的题会自动收进这里。点来源可以回到那一节课，学会了就点「学会了 · 移除」划掉。
              </p>
              <div className="sheet-actions">
                <button type="button" className="btn btn-seal btn-block" onClick={() => setView('quiz')}>
                  去做一组题
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="wrong-head">
                <span className="eyebrow">WRONG BOOK</span>
                <h2 className="section-title">
                  错题本<small> · {wrong.length}</small>
                </h2>
              </div>
              <p className="quiz-intro-note">
                做错的题会留在这里；点来源回到那一课，学会了就点「学会了 · 移除」划掉。错题不会催你复习。
              </p>
              <ul className="wrong-list">
                {wrong.map((w) => (
                  <li className={`wrong-item${leavingWrong === w.id ? ' is-leaving' : ''}`} key={w.id}>
                    <p className="wrong-q">{w.question}</p>
                    <div className="wrong-answers">
                      <span className="is-wrong">你的答案：{w.options[w.picked]}</span>
                      <span className="is-right">正确答案：{w.options[w.answer]}</span>
                    </div>
                    <p className="wrong-explain">{w.explain}</p>
                    <div className="wrong-foot">
                      <button
                        type="button"
                        className="source-link"
                        onClick={() => onOpenLesson(w.lessonId)}
                      >
                        第 {displayNoById(w.lessonId, w.lessonNo)} 课 · {w.lessonTitle}
                        <ChevronRight size={13} />
                      </button>
                      <button
                        type="button"
                        className="wrong-remove"
                        onClick={() => removeWrong(w.id)}
                      >
                        学会了 · 移除
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
