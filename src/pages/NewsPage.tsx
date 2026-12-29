import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import './news-motion.css';
import { useCountUp } from '../hooks/useCountUp';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Plus,
  RefreshCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Masthead from '../components/Masthead';
import ReadBar from '../components/ReadBar';
import type { IssueData, NewsIndexItem } from '../lib/data';
import { loadIssue, matchKeywords } from '../lib/data';
import type { ScriptLine } from '../lib/speech';
import { VOICE_PRESETS, useSpeech } from '../lib/speech';
import { useDoubleRead } from '../lib/useDoubleRead';
import { getKeywords, getRate, saveKeywords, saveRate } from '../lib/store';

const RATES = [0.8, 1, 1.25];
const QUICK_KWS = ['AI', '美联储', '俄乌', '中东', '芯片', '关税'];

function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 领域标签的色条颜色：常见领域固定取典藏色，其余按名称散列到同一色板 */
const FIELD_TONES: Record<string, string> = {
  国际: '#2f5876',
  财经: '#ac843a',
  科技: '#0f8177',
  社会: '#2f6b55',
  军事: '#b5322b',
  文化: '#6d3f95',
  体育: '#cf6a1f',
  健康: '#1c8a5c',
  环境: '#3d6b5e',
  教育: '#a03c6e',
};
const FIELD_FALLBACK = ['#2f5876', '#ac843a', '#2f6b55', '#6d3f95', '#b5322b', '#0f8177', '#cf6a1f', '#a03c6e'];

function fieldTone(name: string): string {
  if (FIELD_TONES[name]) return FIELD_TONES[name];
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return FIELD_FALLBACK[h % FIELD_FALLBACK.length];
}

/** 关闭动效或系统减少动效：直接落到最终静态态 */
function stillMotion(): boolean {
  if (document.documentElement.getAttribute('data-fx') === 'off') return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function RollNum({ value, duration, fromZero }: { value: number; duration?: number; fromZero?: boolean }) {
  return <>{useCountUp(value, duration ?? 640, fromZero ? 0 : undefined)}</>;
}

function Highlight({ text, keywords }: { text: string; keywords: string[] }) {
  if (!keywords.length) return <>{text}</>;
  const terms = [...new Set(keywords.filter(Boolean))].sort((a, b) => b.length - a.length).map(esc);
  if (!terms.length) return <>{text}</>;
  const parts = text.split(new RegExp(`(${terms.join('|')})`, 'gi'));
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark className="hl" key={i}>
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** 去掉“配图建议”和“解说：”前缀后的口语化文本 */
function speechBrief(brief: string): string {
  return brief.split('配图建议：')[0].replace(/^解说：/, '').trim();
}

function buildScript(issue: IssueData, view: 'daily' | 'weekend'): ScriptLine[] {
  if (view === 'weekend') {
    const lines: ScriptLine[] = [{ id: 'intro', text: '欢迎收听世界晚报一周回望。' }];
    lines.push({
      id: 'headline',
      text: `这一周的头条是，${issue.headline.title}。${speechBrief(issue.headline.brief)}`,
    });
    issue.list.forEach((it) => {
      lines.push({ id: it.id, text: `${it.field}。${it.title}。${it.brief}` });
    });
    lines.push({ id: 'outro', text: '以上就是这一周的回望，下周同一时间再见。' });
    return lines;
  }
  const lines: ScriptLine[] = [
    { id: 'intro', text: '欢迎收听世界晚报，睡前语音版。' },
    { id: 'headline', text: `今天头条，${issue.headline.title}。${speechBrief(issue.headline.brief)}` },
  ];
  issue.list.slice(0, 7).forEach((it) => {
    lines.push({ id: it.id, text: `${it.field}。${it.title}。${it.brief}` });
  });
  lines.push({ id: 'outro', text: '以上就是今天的世界晚报，愿你有个好梦。' });
  return lines;
}

function WeekendView({ issue, onGoQuiz }: { issue: IssueData; onGoQuiz: () => void }) {
  const items = [issue.headline, ...issue.list];
  const fields = useMemo(() => {
    const count = new Map<string, number>();
    items.forEach((it) => count.set(it.field, (count.get(it.field) ?? 0) + 1));
    const max = Math.max(1, ...count.values());
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, n, pct: Math.round((n / max) * 100) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue]);

  return (
    <div>
      <section className="paper-card weekend-card sheen">
        <div className="section-head">
          <span className="eyebrow">WEEK IN REVIEW</span>
          <h2 className="section-title">一周回望</h2>
        </div>
        <p className="weekend-lead">
          这一周共收录 <b><RollNum value={items.length} fromZero duration={720} /></b> 条新闻，话题重心落在「
          {fields.slice(0, 3).map((f) => f.name).join('」「') || '综合'}」；头条是「{issue.headline.title}」。
        </p>
        <div className="bar-chart" aria-label="本周领域分布">
          {fields.map((f, i) => (
            <div className="bar-row" key={f.name} style={{ '--bi': i } as CSSProperties}>
              <span className="bar-no" aria-hidden="true">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="bar-name">{f.name}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: f.pct + '%' }} />
              </span>
              <span className="bar-val" aria-label={String(f.n)}>
                <RollNum value={f.n} fromZero duration={760} />
              </span>
            </div>
          ))}
        </div>
        <p className="weekend-note">
          周报统计的是这一期收录的全部条目。想换一个焦点，可以在「今日晚报」里多选几期，或直接用关键词追踪。
        </p>
      </section>

      <button type="button" className="weekend-selfcheck sheen" onClick={onGoQuiz}>
        <span className="selfcheck-text">
          <b>想检验一下这周读到的历史？</b>
          <small>去「自测」随手做几道小题，不记分、不催你。</small>
        </span>
        <span className="selfcheck-go" aria-hidden="true">
          <ArrowRight size={16} />
        </span>
      </button>
    </div>
  );
}

interface Props {
  newsIndex: NewsIndexItem[];
  latestIssue: IssueData | null;
  onIssueChange?: (issue: IssueData) => void;
  onGoQuiz: () => void;
}

export default function NewsPage({ newsIndex, latestIssue, onIssueChange, onGoQuiz }: Props) {
  const [view, setView] = useState<'daily' | 'weekend'>('daily');
  const [entry, setEntry] = useState<NewsIndexItem | null>(
    () => [...newsIndex].sort((a, b) => (a.date < b.date ? 1 : -1))[0] ?? null,
  );
  const [issue, setIssue] = useState<IssueData | null>(latestIssue);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroOpen, setHeroOpen] = useState(false);
  const [keywords, setKeywords] = useState<string[]>(() => getKeywords());
  const [kwInput, setKwInput] = useState('');
  const [rate, setRate] = useState(() => getRate());
  const [leavingKw, setLeavingKw] = useState<string | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const archiveScroller = useRef<HTMLDivElement | null>(null);
  const leaveTimer = useRef<number | null>(null);
  const keywordsRef = useRef(keywords);
  keywordsRef.current = keywords;

  const archive = useMemo(
    () => [...newsIndex].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [newsIndex],
  );

  const lines = useMemo<ScriptLine[]>(
    () => (issue && view === 'daily' ? buildScript(issue, view) : []),
    [issue, view],
  );
  const speech = useSpeech(lines, rate, `news:${issue?.date ?? 'none'}:${view}`);
  useEffect(() => {
    setHeroOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issue?.date, view]);

  const hitMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!issue || !keywords.length) return map;
    [issue.headline, ...issue.list].forEach((it) => {
      const hits = matchKeywords(it, keywords);
      if (hits.length) map.set(it.id, hits);
    });
    return map;
  }, [issue, keywords]);

  const listHits = issue
    ? issue.list.filter((it) => hitMap.has(it.id)).length + (hitMap.has(issue.headline.id) ? 1 : 0)
    : 0;

  const issueShown = useCountUp(entry?.issue ?? 0, 760, 0);
  const hitShown = useCountUp(listHits, 540);
  const issueDate = issue?.date;

  // 头条水印的轻量滚动视差：只写 CSS 变量，不参与布局
  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    if (stillMotion()) {
      el.style.setProperty('--hero-par', '0px');
      return;
    }
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const span = vh / 2 + r.height / 2;
      if (span <= 0) return;
      const p = Math.max(-1, Math.min(1, (vh / 2 - (r.top + r.height / 2)) / span));
      el.style.setProperty('--hero-par', (p * 14).toFixed(1) + 'px');
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [issueDate, view]);

  // 归档日期条：让当前期号滑块保持在可视区中部
  useEffect(() => {
    if (view !== 'daily') return;
    const scroller = archiveScroller.current;
    if (!scroller) return;
    const chip = scroller.querySelector<HTMLElement>('.archive-chip.is-active');
    if (!chip) return;
    const sr = scroller.getBoundingClientRect();
    const cr = chip.getBoundingClientRect();
    const delta = cr.left + cr.width / 2 - (sr.left + sr.width / 2);
    if (Math.abs(delta) < 2) return;
    scroller.scrollBy({ left: delta, behavior: stillMotion() ? 'auto' : 'smooth' });
  }, [entry?.date, view, archive.length]);

  useEffect(
    () => () => {
      if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  const pickIssue = async (e: NewsIndexItem) => {
    if (loading || !issue || entry?.date === e.date) return;
    setLoading(true);
    setError(null);
    try {
      const data = await loadIssue(e);
      speech.stop();
      setIssue(data);
      setEntry(e);
      onIssueChange?.(data);
    } catch {
      setError('这一期暂时取不到，稍后再试。');
    } finally {
      setLoading(false);
    }
  };

  const refresh = async () => {
    if (refreshing || !entry) return;
    setRefreshing(true);
    setError(null);
    const wait = new Promise((r) => setTimeout(r, 650));
    try {
      const data = loadIssue(entry).then((d) => {
        setIssue(d);
        onIssueChange?.(d);
        return true;
      });
      await Promise.all([data, wait]);
    } catch {
      setError('刷新失败，仍显示上次的内容。');
      await wait;
    } finally {
      setRefreshing(false);
    }
  };

  const addKeyword = (raw: string) => {
    const k = raw.trim().slice(0, 12);
    if (!k) return;
    setKwInput('');
    if (keywords.some((x) => x.toLowerCase() === k.toLowerCase())) return;
    if (keywords.length >= 12) return;
    const next = [...keywords, k];
    setKeywords(next);
    saveKeywords(next);
  };

  const commitRemoveKeyword = (k: string) => {
    const next = keywordsRef.current.filter((x) => x !== k);
    setKeywords(next);
    saveKeywords(next);
  };

  const removeKeyword = (k: string) => {
    if (stillMotion()) {
      commitRemoveKeyword(k);
      return;
    }
    if (leavingKw) return;
    setLeavingKw(k);
    if (leaveTimer.current) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      leaveTimer.current = null;
      setLeavingKw(null);
      commitRemoveKeyword(k);
    }, 200);
  };

  const changeRate = (r: number) => {
    setRate(r);
    saveRate(r);
    speech.restartCurrent();
  };

  const speakingId = speech.session ? lines[speech.idx]?.id : undefined;
  const curLineText = lines[Math.min(speech.idx, Math.max(0, lines.length - 1))]?.text ?? '';
  const readId = (id: string) => {
    if (typeof window !== 'undefined' && window.getSelection()?.toString()) return;
    const at = lines.findIndex((l) => l.id === id);
    if (at >= 0) speech.playFrom(at);
  };
  // 双击（触屏为双击轻点）新闻条目才朗读，单击留给阅读与选择文字，避免误触
  const resolveNewsRead = (target: EventTarget | null): string | null => {
    const el = (target as Element | null)?.closest?.('.readable') as HTMLElement | null;
    return el?.dataset.readId ?? null;
  };
  const doubleRead = useDoubleRead(resolveNewsRead, readId);
  const curLine = lines[Math.min(speech.idx, Math.max(0, lines.length - 1))];
  const lineDur = Math.round(Math.max(1800, (Math.max(1, curLine?.text.length ?? 0) * 165) / rate));

  if (!issue) {
    return (
      <div className="page-enter">
        <Masthead kicker="EVENING POST · 晚报" title={<>世界<em>晚报</em></>} />
        <div className="empty-note">
          <p>今晚这一期还没有排好。</p>
          <p>稍后刷新页面，或者先翻翻编年卷。</p>
        </div>
      </div>
    );
  }

  const briefParts = issue.headline.brief.split('配图建议：');
  const suggestion = briefParts[1]?.trim();
  const extra = issue.headline.extra;
  const hasExtra = !!extra && ((extra.timeline?.length ?? 0) > 0 || (extra.stances?.length ?? 0) > 0 || (extra.watch?.length ?? 0) > 0);
  const heroHits = hitMap.get(issue.headline.id) ?? [];

  return (
    <div
      className="page-enter news-page"
      onDoubleClick={doubleRead.onDoubleClick}
      onPointerDown={doubleRead.onPointerDown}
      onPointerUp={doubleRead.onPointerUp}
      onPointerCancel={doubleRead.onPointerCancel}
    >
      <Masthead
        kicker={view === 'daily' ? 'EVENING POST · 晚报' : 'WEEK IN REVIEW · 周报'}
        title={
          <>
            世界<em>{view === 'daily' ? '晚报' : '周报'}</em>
          </>
        }
        sub={
          view === 'daily'
            ? `${issue.date} · 每日更新 · 共 ${issue.list.length + 1} 条`
            : `${issue.date} 这一周 · 看看这周都发生了什么`
        }
      />

      <div className="seg view-seg" role="tablist" aria-label="晚报视图">
        <button type="button" className={view === 'daily' ? 'is-active' : ''} onClick={() => setView('daily')}>
          今日晚报
        </button>
        <button type="button" className={view === 'weekend' ? 'is-active' : ''} onClick={() => setView('weekend')}>
          一周回望
        </button>
      </div>

      {view === 'weekend' ? (
        <WeekendView issue={issue} onGoQuiz={onGoQuiz} />
      ) : (
        <>
          <div className="issue-meta">
            <span className="live-badge">
              <i />
              每日更新
            </span>
            <span className="eyebrow">
              {entry?.issue ? (
                <>
                  第 <b className="issue-no" aria-label={'第 ' + entry.issue + ' 期'}>{issueShown}</b> 期 ·{' '}
                </>
              ) : null}
              {issue.date}
            </span>
            <span className="spacer" />
            <button
              type="button"
              className="icon-btn"
              aria-label="刷新这一期"
              onClick={refresh}
              disabled={refreshing}
            >
              <RefreshCw size={15} className={refreshing ? 'spin' : undefined} />
            </button>
          </div>

          {archive.length > 0 && (
            <div className="archive-row">
              <CalendarDays size={14} color="var(--muted)" aria-hidden="true" />
              <div className="scroller" ref={archiveScroller}>
                {archive.map((e) => (
                  <button
                    key={e.date}
                    type="button"
                    className={`archive-chip${e.date === entry?.date ? ' is-active' : ''}`}
                    onClick={() => pickIssue(e)}
                  >
                    {e.date.slice(5)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading && <p className="keyword-hint">正在调取这一期…</p>}
          {error && <p className="keyword-hint" role="alert">{error}</p>}

          <section className="keyword-box paper-card">
            <div className="section-head">
              <span className="eyebrow">MY WATCHLIST</span>
              <h2 className="section-title">关键词追踪</h2>
            </div>
            <div className="keyword-input-row">
              <input
                className="keyword-input"
                value={kwInput}
                maxLength={12}
                onChange={(e) => setKwInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addKeyword(kwInput);
                  }
                }}
                placeholder="输入关键词，回车添加"
                aria-label="添加关键词"
              />
              <button
                type="button"
                className="btn btn-seal"
                onClick={() => addKeyword(kwInput)}
                disabled={!kwInput.trim()}
              >
                <Plus size={14} />
                追踪
              </button>
            </div>
            <div className="quick-kws">
              {QUICK_KWS.filter((q) => !keywords.some((k) => k.toLowerCase() === q.toLowerCase())).map((q) => (
                <button key={q} type="button" className="quick-kw" onClick={() => addKeyword(q)}>
                  + {q}
                </button>
              ))}
            </div>
            {keywords.length > 0 && (
              <div className="tracked-list">
                {keywords.map((k) => (
                  <span key={k} className={'tracked-chip' + (leavingKw === k ? ' is-leaving' : '')}>
                    <b>{k}</b>
                    <button type="button" aria-label={`移除关键词 ${k}`} onClick={() => removeKeyword(k)}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="keyword-hint">
              {keywords.length ? (
                <>
                  今天有 <b className="hit-roll" aria-label={String(listHits)}>{hitShown}</b> 条新闻命中了你追踪的词，命中处已高亮。
                </>
              ) : (
                '添加关键词后，命中的标题和正文会自动高亮；最多追踪 12 个词。'
              )}
            </p>
          </section>

          <div className={`voice-bar paper-card${speech.playing ? ' is-playing' : ''}`}>
            <button
              type="button"
              className="voice-play"
              aria-label={speech.playing ? '暂停朗读' : speech.session ? '继续朗读' : '播放睡前语音版'}
              onClick={speech.toggle}
            >
              {speech.playing ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <div className="voice-info">
              <div className="voice-title">
                <span>睡前语音版</span>
                <small>{lines.length} 句 · 双击任意条目可从那里开始读</small>
              </div>
              <div className={`voice-meter${speech.playing ? ' is-playing' : ''}`} aria-hidden="true">
                {Array.from({ length: 10 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
              <div className="voice-now ellipsis">
                {speech.session
                  ? lines[Math.min(speech.idx, lines.length - 1)]?.text
                  : '点一下播放键，或双击下面的任意一条新闻开始朗读'}
              </div>
            </div>
            <div className="voice-rates" role="group" aria-label="语速">
              <i
                className="rate-pill"
                aria-hidden="true"
                style={{ '--rate-i': Math.max(0, RATES.indexOf(rate)) } as CSSProperties}
              />
              {RATES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`rate-btn${rate === r ? ' is-active' : ''}`}
                  onClick={() => changeRate(r)}
                >
                  {r}×
                </button>
              ))}
            </div>
            <div className="voice-voices" role="group" aria-label="声线">
              {VOICE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`voice-voice${speech.voiceId === p.id ? ' is-active' : ''}`}
                  aria-pressed={speech.voiceId === p.id}
                  onClick={() => speech.changeVoice(p.id)}
                >
                  {p.short}
                </button>
              ))}
              <button
                type="button"
                className={`voice-voice voice-online${speech.onlineEnabled ? ' is-active' : ''}`}
                aria-pressed={speech.onlineEnabled}
                title="在线神经男声（需先配置 TTS Worker 地址）"
                onClick={speech.toggleOnline}
              >
                在线
              </button>
              <span className="voice-voice-note">{speech.voiceNote ?? '系统声线'}</span>
            </div>
            <span className="voice-line" aria-hidden="true">
              {speech.playing && <i key={speech.idx + '-' + rate} style={{ '--line-d': lineDur + 'ms' } as CSSProperties} />}
            </span>
          </div>

          <article key={`hero-${issue.date}`} ref={heroRef} className={`news-hero${heroHits.length ? ' is-hit' : ''}`}>
            <i className="hero-ring" aria-hidden="true" />
            {heroHits.length > 0 && <i className="hero-hitline" aria-hidden="true" />}
            <div className="hero-top">
              <span className="hero-badge">头条</span>
              <span className="hero-field">{issue.headline.field}</span>
              <span className="hero-date">{issue.date}</span>
            </div>
            <h2
              className={`hero-title readable${speakingId === 'headline' ? ' is-speaking' : ''}`}
              aria-label={issue.headline.title}
              data-read-id="headline"
            >
              {Array.from(issue.headline.title).map((ch, ci) => (
                <span key={ci} className="hero-ch" aria-hidden="true" style={{ '--chi': Math.min(ci, 14) } as CSSProperties}>
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              ))}
            </h2>
            <p className="hero-brief readable" data-read-id="headline">
              {briefParts[0].trim()}
            </p>
            {suggestion && <p className="hero-note">配图建议 · {suggestion}</p>}

            {hasExtra && extra && (
              <>
                <button
                  type="button"
                  className={`hero-toggle${heroOpen ? ' is-open' : ''}`}
                  aria-expanded={heroOpen}
                  onClick={() => setHeroOpen((v) => !v)}
                >
                  一图看懂
                  <ChevronDown size={15} />
                </button>
                <div className={`insights-wrap${heroOpen ? ' is-open' : ''}`} aria-hidden={!heroOpen}>
                  <div className="insights-clip">
                    <div className="insights">
                    {(extra.timeline?.length ?? 0) > 0 && (
                      <div className="insight-card">
                        <div className="insight-label">
                          <i>①</i>事情经过
                        </div>
                        <ol className="step-list">
                          {extra.timeline!.map((step, i) => (
                            <li className="step-item" key={i}>
                              <span className="step-no">{i + 1}</span>
                              <div>
                                <b>{step.t}</b> {step.desc}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {(extra.stances?.length ?? 0) > 0 && (
                      <div className="insight-card">
                        <div className="insight-label">
                          <i>②</i>各方立场
                        </div>
                        {extra.stances!.map((s, i) => (
                          <div className="stance-row" key={i}>
                            <b>{s.who}</b>
                            <span>{s.stance}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {(extra.watch?.length ?? 0) > 0 && (
                      <div className="insight-card">
                        <div className="insight-label">
                          <i>③</i>接下来看什么
                        </div>
                        <ul className="watch-list">
                          {extra.watch!.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </article>

          <div className="section-head news-list-head">
            <span className="eyebrow">TODAY'S BRIEFING</span>
            <h2 className="section-title">今日简报</h2>
            <span className="news-count">{issue.list.length} 条</span>
          </div>

          <ul className="news-list" key={issue.date}>
            {issue.list.map((it, i) => {
              const hits = hitMap.get(it.id) ?? [];
              const speaking = speakingId === it.id;
              return (
                <li
                  key={it.id}
                  className={`news-item paper-card readable${hits.length ? ' is-hit' : ''}${speaking ? ' is-speaking' : ''}`}
                  style={{ '--ni': Math.min(i, 6) } as CSSProperties}
                  data-read-id={it.id}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      readId(it.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  aria-label={`双击朗读：${it.title}`}
                >
                  <span className="news-index">{String(i + 2).padStart(2, '0')}</span>
                  <div className="news-body">
                    <div className="news-top">
                      <span className="news-field" style={{ '--field-c': fieldTone(it.field) } as CSSProperties}>{it.field}</span>
                      {hits.length > 0 && (
                        <span className="news-hit-note">
                          命中「{hits.slice(0, 2).join('、')}」{hits.length > 2 ? ` +${hits.length - 2}` : ''}
                        </span>
                      )}
                    </div>
                    <h3 className="news-title">
                      <Highlight text={it.title} keywords={hits} />
                    </h3>
                    <p className="news-brief">
                      <Highlight text={it.brief} keywords={hits} />
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {speech.session && (
        <ReadBar
          place="page"
          playing={speech.playing}
          idx={speech.idx}
          total={lines.length}
          lineText={curLineText}
          unit="句"
          onToggle={speech.toggle}
          onPrev={speech.prev}
          onNext={speech.next}
          onStop={speech.stop}
          voice={{ value: speech.voiceId, onChange: speech.changeVoice, note: speech.voiceNote, online: { enabled: speech.onlineEnabled, onClick: speech.toggleOnline } }}
        />
      )}

      <p className="footnote">
        内容每日自动排版 · 可添加到主屏幕离线阅读
      </p>
    </div>
  );
}
