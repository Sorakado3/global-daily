import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Dock, { type Tab } from './components/Dock';
import CourseSheet from './components/CourseSheet';
import IntroCurtain from './components/IntroCurtain';
import SandVeil, { type SandKind } from './components/SandVeil';
import PaperAtmos from './components/PaperAtmos';
import { MotionContext, loadEffects, saveEffects } from './lib/motion';
import TimelinePage from './pages/TimelinePage';
import NewsPage from './pages/NewsPage';
import AtlasPage from './pages/AtlasPage';
import QuizPage from './pages/QuizPage';
import type { AtlasData, IssueData, Lane, Lesson, NewsIndexItem, TimelineData } from './lib/data';
import { displayNoOf, loadAtlas, loadIssue, loadNewsIndex, loadTimeline } from './lib/data';
import { getLevel, loadSet, saveSet, setLevel as persistLevel, type Level } from './lib/store';

interface BootData {
  timeline: TimelineData;
  atlas: AtlasData;
  newsIndex: NewsIndexItem[];
  issue: IssueData | null;
}

const FALLBACK_LANE: Lane = { id: 'world', label: '世界', color: '#2f5876' };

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
  const [sand, setSand] = useState<{ key: number; kind: SandKind } | null>(null);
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

  const toggleEffects = useCallback(() => setEffects((v) => !v), []);
  const motionValue = useMemo(() => ({ effects, toggleEffects }), [effects, toggleEffects]);

  const playSand = (kind: SandKind, run: () => void, delay = 480, total = 1100) => {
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
    try {
      sessionStorage.setItem('hqd:intro:seen', '1');
    } catch {
      /* ignore */
    }
    setIntroOpen(false);
    if (effects) {
      clearTimers();
      sandSeq.current += 1;
      setSand({ key: sandSeq.current, kind: 'intro' });
      timers.current.push(window.setTimeout(() => setSand(null), 640));
    }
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
  const prevLesson = openIdx > 0 ? sortedLessons[openIdx - 1] : null;
  const nextLesson = openIdx >= 0 && openIdx < sortedLessons.length - 1 ? sortedLessons[openIdx + 1] : null;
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
        <div className="seal-badge" aria-hidden="true">
          <span>环</span>
          <span>球</span>
          <span>日</span>
          <span>报</span>
        </div>
        <div className="splash-title">环球日报</div>
        <div className="splash-lines" aria-hidden="true">
          <div className="skeleton" />
          <div className="skeleton" />
          <div className="skeleton" />
        </div>
        <div className="splash-note">正在排版今日长卷…</div>
      </div>
    );
  }

  return (
    <MotionContext.Provider value={motionValue}>
      <div>
        <PaperAtmos />
        <div className="shell">
          <div key={tab}>
            {tab === 'timeline' && (
              <TimelinePage
                timeline={data.timeline}
                learned={learned}
                favs={favs}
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

        {introOpen && <IntroCurtain effects={effects} onEnter={enterSite} />}
      </div>
    </MotionContext.Provider>
  );
}
