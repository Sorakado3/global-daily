import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownUp, ArrowRight, Check, Search, Star, X } from 'lucide-react';
import Masthead from '../components/Masthead';
import CivMotif from '../components/CivMotif';
import Orrery from '../components/Orrery';
import type { Lane, Lesson, TimelineData } from '../lib/data';
import { formatYear } from '../lib/data';
import { useReveal } from '../hooks/useReveal';
import { useCountUp } from '../hooks/useCountUp';
import { observeLive } from '../hooks/useLive';

type Period = TimelineData['periods'][number];
import { hexToRgba } from '../lib/color';
import { storageWorks } from '../lib/store';
import { fxMeta, lessonFx } from '../lib/civFx';

const CN_NUM = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];

/* 学习进度备份码：可复制带走，换浏览器或清理站数据后粘贴恢复 */
function encodeProgress(learned: Set<string>, favs: Set<string>): string {
  try {
    const payload = { v: 1, l: [...learned].sort(), f: [...favs].sort() };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

function decodeProgress(code: string): { l: string[]; f: string[] } | null {
  try {
    const s = code.trim().replace(/-/g, '+').replace(/_/g, '/');
    const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
    const bin = atob(s + pad);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (!obj || obj.v !== 1 || !Array.isArray(obj.l) || !Array.isArray(obj.f)) return null;
    const clean = (arr: unknown[]) => arr.filter((x): x is string => typeof x === 'string');
    return { l: clean(obj.l), f: clean(obj.f) };
  } catch {
    return null;
  }
}

function yearShort(year: number): string {
  if (year > 0) return `前${year}`;
  if (year === 0) return '公元1';
  return String(1 - year);
}

/** 把「前 N 年 / 公元 N 年」换算成线性时间轴，再按 500 年分桶：用来判断是否跨过刻度 */
function eraBucket(year: number): number {
  const t = year > 0 ? -year : 1 - year;
  return Math.floor(t / 500);
}

function highlight(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const terms = q
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.join('|')})`, 'gi');
  return text.split(re).map((part, i) =>
    i % 2 === 1 ? (
      <mark className="search-hl" key={i}>
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function LessonCard({
  lesson,
  lessonNo,
  lane,
  learned,
  fav,
  index,
  query = '',
  showTick = false,
  onOpen,
}: {
  lesson: Lesson;
  lessonNo: number;
  lane: Lane;
  learned: boolean;
  fav: boolean;
  index: number;
  query?: string;
  /** 这一课是否跨过了 500 年刻度（时间轴上加一道刻度线） */
  showTick?: boolean;
  onOpen: () => void;
}) {
  const { ref, cls, style } = useReveal((index % 8) * 45);
  const cardRef = useRef<HTMLElement | null>(null);
  const ys = yearShort(lesson.year);
  const color = lane?.color ?? '#2f5876';
  const fx = fxMeta(lessonFx(lesson));
  const fxName = fx.label.includes('·') ? fx.label.slice(fx.label.indexOf('·') + 1).trim() : fx.label;

  // 图腾只在卡片接近视口时缓慢流动；直接改 className，不触发重渲染
  useEffect(() => {
    const row = ref.current;
    const card = cardRef.current;
    if (!row || !card) return;
    return observeLive(row, (live) => card.classList.toggle('is-live', live));
  }, []);

  return (
    <div
      ref={ref}
      className={`tl-row reveal ${cls}${learned ? ' is-learned' : ''}${fav ? ' is-fav' : ''}`}
      data-fx={fx.key}
      style={{
        ...style,
        ['--lane' as string]: color,
        ['--lane-soft' as string]: hexToRgba(color, 0.12),
        ['--fx' as string]: fx.accent,
        ['--fx-soft' as string]: fx.soft,
        ['--fx-deep' as string]: fx.deep,
      }}
      role="button"
      tabIndex={0}
      aria-label={`第${lessonNo}课 ${lesson.title}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <div className="tl-date">
        <div className={`tl-year${ys.length >= 5 ? ' long' : ''}`} title={formatYear(lesson.year)}>
          {ys}
        </div>
        <div className="tl-lesson-no">第 {lessonNo} 课</div>
      </div>
      <div className="tl-axis" aria-hidden="true">
        <span className="tl-axis-line" />
        {showTick && <span className="tl-tick" />}
        <span className={`tl-dot${learned ? ' is-learned' : ''}`} />
      </div>
      <article ref={cardRef} className="tl-card civ-in" data-spot>
        <CivMotif fx={fx.key} className="tl-motif" />
        <div className="tl-card-top">
          <span className="lane-tag">
            <i />
            {lane?.label ?? '世界'}
          </span>
          <span className="tl-card-top-right">
            <span className="tl-fx-name">{fxName}</span>
            <span className={`card-state${learned ? ' is-learned' : ''}`}>
              {fav && <Star size={12} fill="currentColor" className="star" />}
              {learned ? (
                <>
                  <Check size={12} strokeWidth={3} />
                  已掌握
                </>
              ) : (
                '未学'
              )}
            </span>
          </span>
        </div>
        <h3 className="tl-card-title">{highlight(lesson.title, query)}</h3>
        <p className="tl-card-text">{lesson.summary}</p>
        <div className="tl-card-foot">
          <div className="tag-list">
            {lesson.dimensions.slice(0, 3).map((d) => (
              <span className="tag" key={d}>
                {d}
              </span>
            ))}
          </div>
          <span className="more-link">
            详情 <ArrowRight size={13} />
          </span>
        </div>
      </article>
    </div>
  );
}

interface Props {
  timeline: TimelineData;
  learned: Set<string>;
  favs: Set<string>;
  onRestoreProgress?: (learned: string[], favs: string[]) => void;
  onOpenLesson: (lesson: Lesson) => void;
}

export default function TimelinePage({ timeline, learned, favs, onRestoreProgress, onOpenLesson }: Props) {
  const { periods, lanes, lessons } = timeline;
  const [laneFilter, setLaneFilter] = useState<string>('all');
  const [eraFilter, setEraFilter] = useState<string>('all');
  const [dynasty, setDynasty] = useState<string | null>(null);
  const [onlyLearned, setOnlyLearned] = useState(false);
  const [onlyFav, setOnlyFav] = useState(false);
  const [query, setQuery] = useState('');
  // 默认由近及远（最新在前）；切换后由远及近。课号始终由 year 固定，不受排序影响
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');

  const [backupOpen, setBackupOpen] = useState(false);
  const [backupCode, setBackupCode] = useState('');
  const [pasteCode, setPasteCode] = useState('');
  const [backupMsg, setBackupMsg] = useState('');

  const openBackup = () => {
    setBackupCode(encodeProgress(learned, favs));
    setPasteCode('');
    setBackupMsg('');
    setBackupOpen(true);
  };

  const copyBackup = async () => {
    try {
      await navigator.clipboard.writeText(backupCode);
      setBackupMsg('已复制。请粘贴到备忘录、微信收藏或发给自己保存。');
    } catch {
      setBackupMsg('无法自动复制：请长按上面文本框全选后复制。');
    }
  };

  const applyRestore = () => {
    const parsed = decodeProgress(pasteCode);
    if (!parsed) {
      setBackupMsg('备份码无效或未粘贴完整，请再检查一下。');
      return;
    }
    if (!onRestoreProgress) {
      setBackupMsg('当前页面不支持恢复，请刷新后重试。');
      return;
    }
    onRestoreProgress(parsed.l, parsed.f);
    setBackupCode(encodeProgress(new Set(parsed.l), new Set(parsed.f)));
    setBackupMsg(`已恢复：已学 ${parsed.l.length} 课，收藏 ${parsed.f.length} 课。`);
  };

  useEffect(() => {
    if (!backupOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBackupOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [backupOpen]);

  const sorted = useMemo(
    () => [...lessons].sort((a, b) => a.year - b.year || a.lesson - b.lesson),
    [lessons],
  );

  // 展示编号由 year 实时计算，不再依赖 lesson 序号：插入新课不会让旧课跳号
  const noMap = useMemo(
    () => new Map(sorted.map((l, i) => [l.id, sorted.length - i])),
    [sorted],
  );

  const laneMap = useMemo(() => new Map(lanes.map((l) => [l.id, l])), [lanes]);
  const periodMap = useMemo(() => new Map(periods.map((p) => [p.id, p])), [periods]);

  const dynastyOptions = useMemo(() => {
    if (eraFilter === 'all') return [];
    const set = new Set<string>();
    sorted.forEach((l) => {
      if (l.period === eraFilter) l.dynasties.forEach((d) => set.add(d));
    });
    return [...set];
  }, [eraFilter, sorted]);

  const filtered = useMemo(
    () =>
      sorted.filter((l) => {
        if (laneFilter !== 'all' && l.lane !== laneFilter) return false;
        if (eraFilter !== 'all' && l.period !== eraFilter) return false;
        if (dynasty && !l.dynasties.includes(dynasty)) return false;
        if (onlyLearned && !learned.has(l.id)) return false;
        if (onlyFav && !favs.has(l.id)) return false;
        return true;
      }),
    [sorted, laneFilter, eraFilter, dynasty, onlyLearned, onlyFav, learned, favs],
  );

  const termList = useMemo(
    () => query.trim().toLowerCase().split(/\s+/).filter(Boolean),
    [query],
  );

  const matched = useMemo(() => {
    if (!termList.length) return filtered;
    return filtered.filter((l) => {
      const lane = laneMap.get(l.lane)?.label ?? '';
      const period = periodMap.get(l.period)?.label ?? '';
      const no = noMap.get(l.id) ?? l.lesson;
      const hay = [
        l.title,
        l.summary,
        l.intro,
        l.advanced,
        l.dimensions.join(' '),
        l.dynasties.join(' '),
        formatYear(l.year),
        yearShort(l.year),
        String(l.year),
        lane,
        period,
        `第${no}课`,
        `第 ${no} 课`,
      ]
        .join(' ')
        .toLowerCase();
      return termList.every((t) => hay.includes(t));
    });
  }, [filtered, termList, laneMap, periodMap, noMap]);

  const searching = termList.length > 0;
  const learnedCount = sorted.filter((l) => learned.has(l.id)).length;
  const pct = sorted.length ? Math.round((learnedCount / sorted.length) * 100) : 0;
  const nextLesson = [...sorted].reverse().find((l) => !learned.has(l.id)) ?? sorted[0];
  const nextLane = nextLesson ? laneMap.get(nextLesson.lane) : undefined;
  const hasFilter = laneFilter !== 'all' || eraFilter !== 'all' || !!dynasty || onlyLearned || onlyFav;

  // 数字滚动：首屏统计从 0 滚到目标值；动效关闭时直接显示终值
  const learnedShown = useCountUp(learnedCount, 700, 0);
  const favShown = useCountUp(favs.size, 700, 0);
  const periodShown = useCountUp(periods.length, 700, 0);
  const pctShown = useCountUp(pct, 900, 0);

  // 排序只影响展示顺序，不影响课号（noMap）和搜索的先后语义
  const displayed = useMemo(
    () => (order === 'desc' ? filtered : [...filtered].reverse()),
    [filtered, order],
  );
  const matchedShown = useMemo(
    () => (order === 'desc' ? matched : [...matched].reverse()),
    [matched, order],
  );

  // 按断代分组：章节标题要 sticky 钉顶，必须和它的课程放在同一个容器里
  const chapterGroups = useMemo(() => {
    const groups: { period: Period | undefined; idx: number; lessons: Lesson[] }[] = [];
    displayed.forEach((l) => {
      const period = periodMap.get(l.period);
      const last = groups[groups.length - 1];
      if (last && last.period?.id === l.period) {
        last.lessons.push(l);
        return;
      }
      groups.push({ period, idx: periods.findIndex((p) => p.id === l.period), lessons: [l] });
    });
    return groups;
  }, [displayed, periodMap, periods]);

  return (
    <div className="page-enter">
      <Masthead
        kicker="CHRONICLE · 编年卷"
        title={
          <>
            世界历史<em>长卷</em>
          </>
        }
        sub={
          <>
            前 3000 年 — 今天 · 共 {sorted.length} 课 · {CN_NUM.slice(0, periods.length).join('')} 卷时代
          </>
        }
      />

      <div className="course-search-wrap stagger-in" style={{ ['--i' as string]: 1 }}>
        <div className="course-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('');
            }}
            placeholder="搜索课程：课名、关键词、年代…"
            aria-label="搜索课程"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              className="course-search-clear"
              aria-label="清空搜索"
              onClick={() => setQuery('')}
            >
              <X size={14} />
            </button>
          )}
        </div>
        {searching && (
          <div className="search-meta" role="status">
            {matched.length > 0 ? (
              <>
                找到 <b>{matched.length}</b> 门课
                {hasFilter ? '（在当前筛选内）' : ''}
              </>
            ) : (
              <>没有找到相关课程 · 试试「秦」「罗马」「工业革命」「1776」</>
            )}
          </div>
        )}
      </div>

      <div className="progress-wrap stagger-in" style={{ ['--i' as string]: 2 }}>
        <div className="progress-meta">
          <span className="eyebrow">学习进度</span>
          <span className="progress-meta-right">
            <span>
              已探索 <b>{pctShown}%</b>
            </span>
            <button type="button" className="progress-backup" onClick={openBackup}>
              备份进度
            </button>
          </span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="stat-pills">
          <div className="stat-pill" data-spot>
            <i className="spot" aria-hidden="true" />
            <b>{learnedShown}</b>
            <span>/ {sorted.length} 课已学</span>
          </div>
          <div className="stat-pill" data-spot>
            <i className="spot" aria-hidden="true" />
            <b>{favShown}</b>
            <span>课已收藏</span>
          </div>
          <div className="stat-pill" data-spot>
            <i className="spot" aria-hidden="true" />
            <b>{periodShown}</b>
            <span>卷时代</span>
          </div>
        </div>
      </div>

      {!storageWorks() && (
        <div className="storage-warn" role="alert">
          <b>此浏览器没有保存本地数据</b>
          <span>（无痕模式，或关闭了 Cookie / 网站数据）——标记的已学课程下次进入会丢。</span>
          <button type="button" onClick={openBackup}>
            备份 / 恢复进度
          </button>
          <span>或在浏览器设置里允许本站保存 Cookie 与网站数据。</span>
        </div>
      )}

      {nextLesson && (
        <button type="button" className="continue-card has-orrery" data-spot onClick={() => onOpenLesson(nextLesson)}>
          <i className="spot" aria-hidden="true" />
          <span className="continue-num">
            {String(noMap.get(nextLesson.id) ?? nextLesson.lesson).padStart(2, '0')}
          </span>
          <span className="continue-info">
            <span className="continue-kicker">
              继续学习 · {nextLane?.label ?? '世界'}
              {learnedCount === sorted.length ? ' · 全部完成' : ''}
            </span>
            <span className="continue-title">{nextLesson.title}</span>
            <span className="continue-sub">{nextLesson.summary}</span>
          </span>
          <span className="continue-arrow" aria-hidden="true">
            <ArrowRight size={18} />
          </span>
          <Orrery className="continue-orrery" />
        </button>
      )}

      <div className="tl-toolbar stagger-in" style={{ ['--i' as string]: 4 }}>
        <div className="filter-block">
          <div className="filter-row">
            <span className="filter-label">地域</span>
            <div className="filter-track">
              <button
                type="button"
                className={`chip${laneFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setLaneFilter('all')}
              >
                全部
              </button>
              {lanes.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className={`chip${laneFilter === l.id ? ' is-active' : ''}`}
                  onClick={() => setLaneFilter(l.id)}
                >
                  {l.label.replace(/\s/g, '')}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="filter-block">
          <div className="filter-row">
            <span className="filter-label">断代</span>
            <div className="filter-track">
              <button
                type="button"
                className={`chip${eraFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => {
                  setEraFilter('all');
                  setDynasty(null);
                }}
              >
                全部
              </button>
              {periods.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`chip${eraFilter === p.id ? ' is-seal' : ''}`}
                  onClick={() => {
                    setEraFilter(p.id);
                    setDynasty(null);
                  }}
                >
                  {p.label}
                  <small>{p.range}</small>
                </button>
              ))}
            </div>
          </div>
        </div>

        {dynastyOptions.length > 0 && (
          <div className="filter-block">
            <div className="filter-row">
              <span className="filter-label">细分</span>
              <div className="filter-track">
                <button
                  type="button"
                  className={`chip${dynasty === null ? ' is-gold' : ''}`}
                  onClick={() => setDynasty(null)}
                >
                  不限
                </button>
                {dynastyOptions.map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`chip${dynasty === d ? ' is-gold' : ''}`}
                    onClick={() => setDynasty(d)}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="filter-block filter-row toggles">
          <button
            type="button"
            className={`chip${onlyLearned ? ' is-seal' : ''}`}
            aria-pressed={onlyLearned}
            onClick={() => setOnlyLearned((v) => !v)}
          >
            只看已学
          </button>
          <button
            type="button"
            className={`chip${onlyFav ? ' is-gold' : ''}`}
            aria-pressed={onlyFav}
            onClick={() => setOnlyFav((v) => !v)}
          >
            ★ 只看收藏
          </button>
          {hasFilter && (
            <button
              type="button"
              className="chip chip-clear"
              onClick={() => {
                setLaneFilter('all');
                setEraFilter('all');
                setDynasty(null);
                setOnlyLearned(false);
                setOnlyFav(false);
              }}
            >
              清除筛选
            </button>
          )}
          <button
            type="button"
            className="chip chip-order"
            aria-label={order === 'desc' ? '当前由近及远，点击改为由远及近' : '当前由远及近，点击改为由近及远'}
            onClick={() => setOrder((v) => (v === 'desc' ? 'asc' : 'desc'))}
          >
            <ArrowDownUp size={13} aria-hidden="true" />
            {order === 'desc' ? '由近及远' : '由远及近'}
          </button>
        </div>
      </div>

      <div className="tl-list">
        {displayed.length === 0 && (
          <div className="empty-note">
            <p>这个筛选下还没有课程。</p>
            <p>换一个条件，或者清除筛选看看整条长卷。</p>
          </div>
        )}

        {displayed.length > 0 && searching && matched.length === 0 && (
          <div className="empty-note">
            <p>没有找到相关课程。</p>
            <p>换一个关键词，或者清空搜索再看看整条长卷。</p>
          </div>
        )}

        {displayed.length > 0 &&
          searching &&
          matchedShown.map((l, i) => (
            <LessonCard
              key={l.id}
              lesson={l}
              lessonNo={noMap.get(l.id) ?? l.lesson}
              lane={laneMap.get(l.lane) ?? { id: l.lane, label: '世界', color: '#2f5876' }}
              learned={learned.has(l.id)}
              fav={favs.has(l.id)}
              index={i}
              query={query}
              onOpen={() => onOpenLesson(l)}
            />
          ))}

        {!searching &&
          chapterGroups.map((group) => (
            <section className="tl-chapter" key={`${group.period?.id ?? 'x'}-${group.lessons[0].id}`}>
              {group.period && (
                <div className="chapter reveal is-in">
                  <span className="chapter-num">{CN_NUM[group.idx] ?? group.idx + 1}</span>
                  <span className="chapter-main">
                    <span className="chapter-label">{group.period.label}</span>
                    <span className="chapter-range">{group.period.range}</span>
                  </span>
                  <span className="chapter-rule" />
                </div>
              )}
              {group.lessons.map((l, i) => {
                const prev = i > 0 ? group.lessons[i - 1] : null;
                return (
                  <LessonCard
                    key={l.id}
                    lesson={l}
                    lessonNo={noMap.get(l.id) ?? l.lesson}
                    lane={laneMap.get(l.lane) ?? { id: l.lane, label: '世界', color: '#2f5876' }}
                    learned={learned.has(l.id)}
                    fav={favs.has(l.id)}
                    index={i}
                    showTick={!!prev && eraBucket(prev.year) !== eraBucket(l.year)}
                    onOpen={() => onOpenLesson(l)}
                  />
                );
              })}
            </section>
          ))}
      </div>

      {backupOpen && createPortal(
        <div
          className="prog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="备份学习进度"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBackupOpen(false);
          }}
        >
          <div className="prog-modal">
            <button type="button" className="prog-close" onClick={() => setBackupOpen(false)} aria-label="关闭">
              ×
            </button>
            <div className="prog-kicker">学习进度备份</div>
            <h3>换浏览器、清理数据后也能找回进度</h3>
            <p className="prog-tip">
              下面这串是备份码，包含已学 {learned.size} 课、收藏 {favs.size} 课。复制后存到备忘录或发给自己；
              在新页面粘贴即可恢复。
            </p>
            <label className="prog-label" htmlFor="prog-code-out">
              我的备份码
            </label>
            <textarea
              id="prog-code-out"
              className="prog-code"
              readOnly
              rows={3}
              value={backupCode}
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="prog-row">
              <button type="button" className="prog-btn" onClick={copyBackup}>
                复制备份码
              </button>
              <button type="button" className="prog-btn ghost" onClick={() => setBackupCode(encodeProgress(learned, favs))}>
                刷新备份码
              </button>
            </div>
            <label className="prog-label" htmlFor="prog-code-in">
              粘贴备份码恢复
            </label>
            <textarea
              id="prog-code-in"
              className="prog-code"
              rows={3}
              value={pasteCode}
              onChange={(e) => setPasteCode(e.target.value)}
              placeholder="把之前保存的备份码粘贴到这里"
            />
            <div className="prog-row">
              <button type="button" className="prog-btn" onClick={applyRestore} disabled={!pasteCode.trim()}>
                恢复进度
              </button>
            </div>
            {backupMsg && (
              <p className="prog-msg" role="status">
                {backupMsg}
              </p>
            )}
            <p className="prog-tip prog-tip-2">
              华为浏览器如果每次退出都清空网站数据，可在「设置 → 隐私 → 清除浏览数据」里取消自动清理，
              把本站加入书签后从书签打开，并在离开前点一次「备份进度」。
            </p>
          </div>
        </div>
        , document.body)}

      <p className="footnote">共 {sorted.length} 课 · 数据本地缓存，可离线阅读</p>
    </div>
  );
}
