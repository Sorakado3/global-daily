import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Dock, { type Tab } from './components/Dock';
import CourseSheet from './components/CourseSheet';
import IntroCurtain from './components/IntroCurtain';
import SandVeil, { type SandKind } from './components/SandVeil';
import PaperAtmos from './components/PaperAtmos';
import SpotLight from './components/SpotLight';
import ScrollFx from './components/ScrollFx';
import TouchFx from './components/TouchFx';
import GlobeOpening from './components/GlobeOpening';
import {
  MotionContext,
  applyTheme,
  loadEffects,
  loadTheme,
  saveEffects,
  saveTheme,
  type Theme,
} from './lib/motion';
import TimelinePage from './pages/TimelinePage';
import NewsPage from './pages/NewsPage';
import AtlasPage from './pages/AtlasPage';
import QuizPage from './pages/QuizPage';
import type { AtlasData, IssueData, Lane, Lesson, NewsIndexItem, TimelineData } from './lib/data';
import { displayNoOf, loadAtlas, loadIssue, loadNewsIndex, loadTimeline } from './lib/data';
import { getLevel, loadSet, loadSetBackups, saveSet, setLevel as persistLevel, type Level } from './lib/store';

interface BootData {
  timeline: TimelineData;
  atlas: AtlasData;
  newsIndex: NewsIndexItem[];
  issue: IssueData | null;
}

const FALLBACK_LANE: Lane = { id: 'world', label: '世界', color: '#2f5876' };

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function tabFromHash(): Tab {
  const h = window.location.hash.replace('#', '');
  return h === 'news' || h === 'atlas' || h === 'quiz' ? h : 'timeline';
}

function currentIssueEntry(index: NewsIndexItem[]): NewsIndexItem | null {
  if (!index.length) return null;
  return [...index].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

export default function App() {
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [data, setData] = useState<BootData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issue, setIssue] = useState<IssueData | null>(null);
  const [openLessonId, setOpenLessonId] = useState<string | null>(null);
  const [closingSheet, setClosingSheet] = useState(false);
  const [learned, setLearned] = useState<Set<string>>(() => loadSet('learned'));
  const [favs, setFavs] = useState<Set<string>>(() => loadSet('favs'));
  const [level, setLevel] = useState<Level>(() => getLevel());
  const [effects, setEffects] = useState<boolean>(() => loadEffects());
  const [theme, setTheme] = useState<Theme>(() => loadTheme());
  const [sand, setSand] = useState<{ key: number; kind: SandKind } | null>(null);
  const [unroll, setUnroll] = useState(false);
  const [globeOpening, setGlobeOpening] = useState(false);
  const [pageEpoch, setPageEpoch] = useState(0);
  const unrollPlayed = useRef(false);
  const [introOpen, setIntroOpen] = useState<boolean>(() => {
    try {
      if (sessionStorage.getItem('hqd:intro:seen')) return false;
    } catch {
      /* sessionStorage 不可用时仍按无 hash 播放 */
    }
    return window.location.hash.replace('#', '') === '';
  });
  const sandSeq = useRef(0);
  const timers = useRef<number[]>([]);
  const sheetTimer = useRef<number | null>(null);

  const learnedRef = useRef(learned);
  const favsRef = useRef(favs);
  learnedRef.current = learned;
  favsRef.current = favs;

  // 启动时从 IndexedDB 找回备份：华为浏览器等若清掉 localStorage，进度仍可恢复
  useEffect(() => {
    let alive = true;
    loadSetBackups()
      .then((bak) => {
        if (!alive || !bak) return;
        if (bak.learned && bak.learned.length) {
          setLearned((prev) => {
            const next = new Set(prev);
            let changed = false;
            for (const id of bak.learned!) {
              if (!next.has(id)) {
                next.add(id);
                changed = true;
              }
            }
            if (!changed) return prev;
            saveSet('learned', next);
            return next;
          });
        }
        if (bak.favs && bak.favs.length) {
          setFavs((prev) => {
            const next = new Set(prev);
            let changed = false;
            for (const id of bak.favs!) {
              if (!next.has(id)) {
                next.add(id);
                changed = true;
              }
            }
            if (!changed) return prev;
            saveSet('favs', next);
            return next;
          });
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 离开/切到后台时再写一次：部分手机浏览器异步落盘，快速关页会丢掉刚写入的 localStorage
  useEffect(() => {
    const flush = () => {
      try {
        saveSet('learned', learnedRef.current);
        saveSet('favs', favsRef.current);
      } catch {
        /* 忽略 */
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // 请求浏览器把站点数据视为持久数据，降低被自动清理的概率（支持的浏览器才生效）
  useEffect(() => {
    try {
      const st = navigator.storage as StorageManager | undefined;
      if (st && typeof st.persist === 'function') void st.persist().catch(() => {});
    } catch {
      /* 忽略 */
    }
  }, []);

  const clearTimers = useCallback(() => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  }, []);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
      if (sheetTimer.current) window.clearTimeout(sheetTimer.current);
    },
    [],
  );

  useEffect(() => {
    document.documentElement.dataset.fx = effects ? 'on' : 'off';
    saveEffects(effects);
  }, [effects]);

  useEffect(() => {
    applyTheme(theme);
    saveTheme(theme);
  }, [theme]);

  const toggleEffects = useCallback(() => setEffects((v) => !v), []);
  const toggleTheme = useCallback(() => setTheme((v) => (v === 'dark' ? 'light' : 'dark')), []);
  const motionValue = useMemo(
    () => ({ effects, toggleEffects, theme, toggleTheme }),
    [effects, toggleEffects, theme, toggleTheme],
  );

  const playSand = (kind: SandKind, run: () => void, delay = 320, total = 820) => {
    if (!effects) {
      run();
      return;
    }
    clearTimers();
    sandSeq.current += 1;
    setSand({ key: sandSeq.current, kind });
    timers.current.push(window.setTimeout(run, delay));
    timers.current.push(window.setTimeout(() => setSand(null), total));
  };

  const switchTab = (next: Tab) => {
    if (next === tab) return;
    playSand('tab', () => {
      setTab(next);
      window.scrollTo(0, 0);
    });
  };

  const enterSite = () => {
    if (!introOpen) return;
    try {
      sessionStorage.setItem('hqd:intro:seen', '1');
    } catch {
      /* ignore */
    }
    // 幕布直接撤下，转场交给页面展卷（左右拉开）；风沙（640ms）衬在纸面之后
    setIntroOpen(false);
    if (!effects) return;
    clearTimers();
    sandSeq.current += 1;
    setSand({ key: sandSeq.current, kind: 'intro' });
    timers.current.push(window.setTimeout(() => setSand(null), 640));
    // 首次进站：幕布之后接一段地球开场镜头（可跳过）。
    // 动效关闭 / 系统减少动效时不播，直接进入展卷。
    if (!prefersReducedMotion()) setGlobeOpening(true);
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [timeline, atlas, newsIndex] = await Promise.all([loadTimeline(), loadAtlas(), loadNewsIndex()]);
        let firstIssue: IssueData | null = null;
        const entry = currentIssueEntry(newsIndex);
        if (entry) {
          try {
            firstIssue = await loadIssue(entry);
          } catch {
            firstIssue = null;
          }
        }
        if (!alive) return;
        setData({ timeline, atlas, newsIndex, issue: firstIssue });
        setIssue(firstIssue);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : '数据加载失败');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const hash = tab === 'timeline' ? '' : `#${tab}`;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
  }, [tab]);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 兜底：开场镜头若因任何原因没有回调，也绝不能把页面一直挡住
  useEffect(() => {
    if (!globeOpening) return;
    const t = window.setTimeout(() => setGlobeOpening(false), 7000);
    return () => window.clearTimeout(t);
  }, [globeOpening]);

  // 展卷遮罩播完即卸载（独立计时，切页也不会把它卡住）
  useEffect(() => {
    if (!unroll) return;
    const t = window.setTimeout(() => setUnroll(false), 960);
    return () => window.clearTimeout(t);
  }, [unroll]);

  const lessons = data?.timeline.lessons;
  const sortedLessons = useMemo(
    () => (lessons ? [...lessons].sort((a, b) => a.year - b.year || a.lesson - b.lesson) : []),
    [lessons],
  );
  const openCourse: Lesson | null = useMemo(
    () => (openLessonId ? sortedLessons.find((l) => l.id === openLessonId) ?? null : null),
    [openLessonId, sortedLessons],
  );
  const openIdx = openCourse ? sortedLessons.findIndex((l) => l.id === openCourse.id) : -1;
  // 按课号顺序：上一课 = 更早的年代（编号更小），下一课 = 更晚的年代（编号更大）
  const prevLesson = openIdx >= 0 && openIdx < sortedLessons.length - 1 ? sortedLessons[openIdx + 1] : null;
  const nextLesson = openIdx > 0 ? sortedLessons[openIdx - 1] : null;
  const openLane: Lane =
    (openCourse && data?.timeline.lanes.find((l) => l.id === openCourse.lane)) || FALLBACK_LANE;

  useEffect(() => {
    document.body.classList.toggle('sheet-open', !!openCourse);
    return () => document.body.classList.remove('sheet-open');
  }, [openCourse]);

  const toggleLearned = (id: string) => {
    setLearned((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSet('learned', next);
      return next;
    });
  };

  const toggleFav = (id: string) => {
    setFavs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      saveSet('favs', next);
      return next;
    });
  };

  const changeLevel = (l: Level) => {
    setLevel(l);
    persistLevel(l);
  };

  const restoreProgress = (lIds: string[], fIds: string[]) => {
    const valid = new Set(sortedLessons.map((l) => l.id));
    setLearned(() => {
      const next = new Set(lIds.filter((id) => valid.has(id)));
      saveSet('learned', next);
      return next;
    });
    setFavs(() => {
      const next = new Set(fIds.filter((id) => valid.has(id)));
      saveSet('favs', next);
      return next;
    });
  };

  const openByNumber = (lessonNo: number) => {
    const lesson = sortedLessons.find((l) => l.lesson === lessonNo);
    if (lesson) setOpenLessonId(lesson.id);
  };

  const openLesson = (id: string) => {
    if (sheetTimer.current) {
      window.clearTimeout(sheetTimer.current);
      sheetTimer.current = null;
    }
    setClosingSheet(false);
    setOpenLessonId(id);
  };

  const closeSheet = () => {
    if (!openCourse) return;
    if (sheetTimer.current) {
      window.clearTimeout(sheetTimer.current);
      sheetTimer.current = null;
    }
    if (!effects) {
      setClosingSheet(false);
      setOpenLessonId(null);
      return;
    }
    setClosingSheet(true);
    sheetTimer.current = window.setTimeout(() => {
      sheetTimer.current = null;
      setClosingSheet(false);
      setOpenLessonId(null);
    }, 440);
  };

  if (error) {
    return (
      <div className="shell">
        <div className="error-card paper-card">
          <h2>页面没能加载出来</h2>
          <p>{error}。可能是网络不稳定，或者数据文件还没有生成好。</p>
          <button type="button" className="btn btn-seal" onClick={() => window.location.reload()}>
            重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="splash" aria-live="polite">
        <div className="seal-badge seal-long" aria-hidden="true">
          <span>世</span>
          <span>界</span>
          <span>历</span>
          <span>史</span>
          <span>长</span>
          <span>卷</span>
        </div>
        <div className="splash-title">世界历史长卷</div>
        <div className="splash-lines" aria-hidden="true">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
        <div className="splash-note">正在排版今日长卷…</div>
      </div>
    );
  }

  // 首屏展卷：时间轴第一次出现、且开场卷帘已经收起时播一次。
  // 在渲染期直接置位（React 会在提交前重渲染），避免先画出一帧页面再盖上遮罩；
  // 同时让整页重新挂载，报头落字、朱印、卡片入场与卷轴展开同步。
  if (data && tab === 'timeline' && !introOpen && !globeOpening && effects && !unrollPlayed.current) {
    unrollPlayed.current = true;
    setUnroll(true);
    setPageEpoch((n) => n + 1);
  }

  return (
    <MotionContext.Provider value={motionValue}>
      <div className={globeOpening ? 'is-globe-opening' : undefined}>
        <div className="read-progress-line" aria-hidden="true" />
        <PaperAtmos />
        <SpotLight />
        <ScrollFx />
        <TouchFx />
        <div className="shell">
          <div key={`${tab}-${pageEpoch}`}>
            {tab === 'timeline' && (
              <TimelinePage
                timeline={data.timeline}
                learned={learned}
                favs={favs}
                onRestoreProgress={restoreProgress}
                onOpenLesson={(lesson) => openLesson(lesson.id)}
              />
            )}
            {tab === 'news' && (
              <NewsPage
                newsIndex={data.newsIndex}
                latestIssue={data.issue}
                onIssueChange={setIssue}
                onGoQuiz={() => switchTab('quiz')}
              />
            )}
            {tab === 'atlas' && (
              <AtlasPage
                atlas={data.atlas}
                timeline={data.timeline}
                places={issue?.places ?? []}
                onOpenLesson={openByNumber}
              />
            )}
            {tab === 'quiz' && (
              <QuizPage
                timeline={data.timeline}
                learned={learned}
                onGoTimeline={() => switchTab('timeline')}
                onOpenLesson={(id) => openLesson(id)}
              />
            )}
          </div>
        </div>

        <Dock tab={tab} onChange={switchTab} />

        {openCourse && (
          <CourseSheet
            course={openCourse}
            lessonNo={displayNoOf(openCourse, sortedLessons)}
            lane={openLane}
            learned={learned.has(openCourse.id)}
            fav={favs.has(openCourse.id)}
            level={level}
            onLevelChange={changeLevel}
            onToggleLearned={() => toggleLearned(openCourse.id)}
            onToggleFav={() => toggleFav(openCourse.id)}
            closing={closingSheet}
            onClose={closeSheet}
            prev={prevLesson}
            next={nextLesson}
            onNavigate={(l) => openLesson(l.id)}
          />
        )}

        {sand && <SandVeil key={sand.key} kind={sand.kind} />}

        {unroll && (
          <div className="unroll" aria-hidden="true">
            <i className="unroll-half unroll-half--l" />
            <i className="unroll-half unroll-half--r" />
          </div>
        )}

        {introOpen && <IntroCurtain effects={effects} onEnter={enterSite} />}

        {globeOpening && (
          <GlobeOpening
            atlas={data.atlas}
            effects={effects}
            durationMs={2400}
            onDone={() => setGlobeOpening(false)}
          />
        )}
      </div>
    </MotionContext.Provider>
  );
}
