import { useEffect, useMemo, useState } from 'react';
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
import type { IssueData, NewsIndexItem } from '../lib/data';
import { loadIssue, matchKeywords } from '../lib/data';
import type { ScriptLine } from '../lib/speech';
import { useSpeech } from '../lib/speech';
import { getKeywords, getRate, saveKeywords, saveRate } from '../lib/store';

const RATES = [0.8, 1, 1.25];
const QUICK_KWS = ['AI', '美联储', '俄乌', '中东', '芯片', '关税'];

function esc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
    const lines: ScriptLine[] = [{ id: 'intro', text: '欢迎收听环球晚报一周回望。' }];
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
    { id: 'intro', text: '欢迎收听环球晚报，睡前语音版。' },
    { id: 'headline', text: `今天头条，${issue.headline.title}。${speechBrief(issue.headline.brief)}` },
  ];
  issue.list.slice(0, 7).forEach((it) => {
    lines.push({ id: it.id, text: `${it.field}。${it.title}。${it.brief}` });
  });
  lines.push({ id: 'outro', text: '以上就是今天的环球晚报，愿你有个好梦。' });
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
          这一周共收录 <b>{items.length}</b> 条新闻，话题重心落在「
          {fields.slice(0, 3).map((f) => f.name).join('」「') || '综合'}」；头条是「{issue.headline.title}」。
        </p>
        <div className="bar-chart" aria-label="本周领域分布">
          {fields.map((f) => (
            <div className="bar-row" key={f.name}>
              <span className="bar-name">{f.name}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${f.pct}%` }} />
              </span>
              <span className="bar-val">{f.n}</span>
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

  const archive = useMemo(
    () => [...newsIndex].sort((a, b) => (a.date < b.date ? 1 : -1)),
    [newsIndex],
  );

  const lines = useMemo<ScriptLine[]>(
    () => (issue && view === 'daily' ? buildScript(issue, view) : []),
    [issue, view],
  );
  const speech = useSpeech(lines, rate);
  const stopSpeech = speech.stop;
  useEffect(() => {
    stopSpeech();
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

  const removeKeyword = (k: string) => {
    const next = keywords.filter((x) => x !== k);
    setKeywords(next);
    saveKeywords(next);
  };

  const changeRate = (r: number) => {
    setRate(r);
    saveRate(r);
    speech.restartCurrent();
  };

  const speakingId = speech.playing ? lines[speech.idx]?.id : undefined;

  if (!issue) {
    return (
      <div className="page-enter">
        <Masthead kicker="EVENING POST · 晚报" title={<>环球<em>晚报</em></>} />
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
    <div className="page-enter">
      <Masthead
        kicker={view === 'daily' ? 'EVENING POST · 晚报' : 'WEEK IN REVIEW · 周报'}
        title={
          <>
            环球<em>{view === 'daily' ? '晚报' : '周报'}</em>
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
              {entry?.issue ? `第 ${entry.issue} 期 · ` : ''}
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
              <div className="scroller">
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
                  <span key={k} className="tracked-chip">
                    <b>{k}</b>
                    <button type="button" aria-label={`移除关键词 ${k}`} onClick={() => removeKeyword(k)}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="keyword-hint">
              {keywords.length
                ? `今天有 ${listHits} 条新闻命中了你追踪的词，命中处已高亮。`
                : '添加关键词后，命中的标题和正文会自动高亮；最多追踪 12 个词。'}
            </p>
          </section>

          <div className={`voice-bar paper-card${speech.playing ? ' is-playing' : ''}`}>
            <button
              type="button"
              className="voice-play"
              aria-label={speech.playing ? '停止语音' : '播放睡前语音版'}
              onClick={speech.toggle}
            >
              {speech.playing ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <div className="voice-info">
              <div className="voice-title">
                <span>睡前语音版</span>
                <small>{lines.length} 句 · 点条目可对照阅读</small>
              </div>
              <div className={`voice-meter${speech.playing ? ' is-playing' : ''}`} aria-hidden="true">
                {Array.from({ length: 10 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
              <div className="voice-now ellipsis">
                {speech.playing
                  ? lines[Math.min(speech.idx, lines.length - 1)]?.text
                  : '点一下播放键，让新闻陪你入睡'}
              </div>
            </div>
            <div className="voice-rates" role="group" aria-label="语速">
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
          </div>

          <article className={`news-hero${heroHits.length ? ' is-hit' : ''}`}>
            <div className="hero-top">
              <span className="hero-badge">头条</span>
              <span className="hero-field">{issue.headline.field}</span>
              <span className="hero-date">{issue.date}</span>
            </div>
            <h2 className="hero-title">{issue.headline.title}</h2>
            <p className="hero-brief">{briefParts[0].trim()}</p>
            {suggestion && <p className="hero-note">配图建议 · {suggestion}</p>}

            {hasExtra && (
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
                {heroOpen && extra && (
                  <div className="insights fade-anim">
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
                )}
              </>
            )}
          </article>

          <div className="section-head news-list-head">
            <span className="eyebrow">TODAY'S BRIEFING</span>
            <h2 className="section-title">今日简报</h2>
            <span className="news-count">{issue.list.length} 条</span>
          </div>

          <ul className="news-list">
            {issue.list.map((it, i) => {
              const hits = hitMap.get(it.id) ?? [];
              const speaking = speakingId === it.id;
              return (
                <li
                  key={it.id}
                  className={`news-item paper-card${hits.length ? ' is-hit' : ''}${speaking ? ' is-speaking' : ''}`}
                >
                  <span className="news-index">{String(i + 2).padStart(2, '0')}</span>
                  <div className="news-body">
                    <div className="news-top">
                      <span className="news-field">{it.field}</span>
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

      <p className="footnote">
        内容每日自动排版 · 可添加到主屏幕离线阅读
      </p>
    </div>
  );
}
