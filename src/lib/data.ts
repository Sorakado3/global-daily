import type { Level } from './store';

export interface Period {
  id: string;
  label: string;
  range: string;
}

export interface Lane {
  id: string;
  label: string;
  color: string;
}

export interface Lesson {
  id: string;
  year: number;
  lane: string;
  period: string;
  lesson: number;
  title: string;
  /** 可选：手工指定文明滤镜（覆盖按朝代/地域自动判断） */
  fx?: string;
  summary: string;
  intro: string;
  advanced: string;
  dimensions: string[];
  dynasties: string[];
  thought: string;
}

export interface TimelineData {
  periods: Period[];
  lanes: Lane[];
  lessons: Lesson[];
}

/**
 * 课程在时间线上的展示编号「第 N 课」。
 * 由 year 实时计算（越新的课编号越大，与编年卷从上到下的顺序相反），
 * 与稳定的内部课号 lesson / id 解耦：往后往任意年代插课，只需分配新的内部课号，
 * 展示编号会自动顺延，收藏、已学、错题记录和文件引用都不受影响。
 */
export function displayNoOf(target: Pick<Lesson, 'id' | 'lesson' | 'year'>, lessons: Lesson[]): number {
  const sorted = [...lessons].sort((a, b) => a.year - b.year || a.lesson - b.lesson);
  const idx = sorted.findIndex((l) => l.id === target.id);
  return idx < 0 ? target.lesson : sorted.length - idx;
}

export interface CivNode {
  id: string;
  name: string;
  period: string;
  x: number;
  y: number;
  color: string;
  desc: string;
  lesson?: string;
}

export interface RelTypeStyle {
  label: string;
  color: string;
  dash?: string;
  width: number;
}

export interface RelEdge {
  from: string;
  to: string;
  type: string;
  label: string;
  lesson?: string;
}

export interface MapSpot {
  name: string;
  lon: number;
  lat: number;
  color?: string;
  r?: number;
}

export interface EraLayer {
  year: number;
  label: string;
  spots: MapSpot[];
}

export interface Place {
  name: string;
  lon: number;
  lat: number;
  news: string;
  source?: string;
  lesson?: string;
  linkText?: string;
}

export interface AtlasData {
  periods: Period[];
  map: { width: number; height: number; coast: string; borders?: string };
  linkTypes: Record<string, RelTypeStyle>;
  civs: CivNode[];
  links: RelEdge[];
  eras: EraLayer[];
  todayPlaces: Place[];
}

export interface NewsItem {
  id: string;
  field: string;
  title: string;
  brief: string;
  keywords_hint?: string[];
}

export interface Headline extends NewsItem {
  extra?: {
    timeline?: { t: string; desc: string }[];
    stances?: { who: string; stance: string }[];
    watch?: string[];
  };
}

export interface IssueData {
  date: string;
  headline: Headline;
  list: NewsItem[];
  places?: Place[];
}

export interface NewsIndexItem {
  date: string;
  issue?: number;
  field?: string;
  title?: string;
  file?: string;
}

export interface ArticleBlock {
  h: string;
  p: string;
}

export interface ArticleImage {
  src?: string;
  dataUrl?: string;
  url?: string;
  caption?: string;
  credit?: string;
  /** 插在正文第几块之后（0 起）；缺省时均匀分布到正文中 */
  after?: number;
}

export interface BookRef {
  title: string;
  author?: string;
  note?: string;
  level?: string;
}

export interface SourceRef {
  title: string;
  url?: string;
}

/** 实时索引的一条术语：term 为正文原样子串，fig 为展示图号（1 起，按正文出现顺序） */
export interface TermRef {
  term: string;
  /** 借用课文展示图号（1–3）；只有注释、没有专属图的术语可省略 */
  fig?: number;
  note?: string;
  /** 术语专属插图（v13.1）：有则弹层优先用这张图，不再借用课文 Fig. */
  img?: string;
  /** 术语专属图的图注 */
  caption?: string;
  /** true = 实物/实景照片（real photo）；缺省 = 原创示意图 */
  real?: boolean;
  /** 实拍图来源说明（仅 real 图使用） */
  credit?: string;
}

export interface FullArticle {
  lesson: number;
  title: string;
  blocks: ArticleBlock[];
  images: ArticleImage[];
  thought: string;
  books?: BookRef[];
  sources?: SourceRef[];
  terms?: TermRef[];
}

export interface LessonsIndex {
  available: { lesson: number; title: string }[];
}

export const BASE = import.meta.env.BASE_URL || '/';

/** 把数据文件里的绝对路径（/data/...）转成带部署前缀的地址 */
export function assetUrl(path: string | undefined): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  const clean = path.replace(/^\.?\//, '');
  return `${BASE}${clean}`;
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(assetUrl(path), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`加载失败 ${res.status}：${path}`);
  return (await res.json()) as T;
}

export const loadTimeline = () => getJson<TimelineData>('data/timeline.json');
export const loadAtlas = () => getJson<AtlasData>('data/atlas.json');

export async function loadNewsIndex(): Promise<NewsIndexItem[]> {
  try {
    const raw = await getJson<unknown>('data/news/index.json');
    if (Array.isArray(raw)) return raw as NewsIndexItem[];
    const obj = raw as { issues?: NewsIndexItem[]; items?: NewsIndexItem[] };
    return obj.issues ?? obj.items ?? [];
  } catch {
    return [];
  }
}

export async function loadIssue(entry: NewsIndexItem): Promise<IssueData> {
  if (entry.file) return getJson<IssueData>(entry.file);
  return getJson<IssueData>(`data/news/${entry.date}.json`);
}

export async function loadLessonsIndex(): Promise<LessonsIndex> {
  try {
    return await getJson<LessonsIndex>('data/lessons/index.json');
  } catch {
    return { available: [] };
  }
}

export function loadArticle(lesson: number): Promise<FullArticle> {
  return getJson<FullArticle>(`data/lessons/${lesson}.json`);
}

export function formatYear(year: number): string {
  if (year > 0) return `前${year}年`;
  if (year === 0) return '公元1年';
  return `公元${1 - year}年`;
}

export function summaryOf(lesson: Lesson, level: Level): string {
  return level === 'advanced' ? lesson.advanced : lesson.intro;
}

export function eraOf(year: number): string {
  if (year >= 771) return 'origin'; // year>0 表示公元前；这里只作兜底，不用于筛选
  return 'modern';
}

/** 根据课程年份推断所属时代（用于“继续学习”等辅助） */
export function formatDateCN(d: Date): string {
  const wd = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 星期${wd}`;
}

export function matchKeywords(item: { title: string; brief: string; keywords_hint?: string[] }, keywords: string[]): string[] {
  if (!keywords.length) return [];
  const hay = `${item.title} ${item.brief} ${(item.keywords_hint ?? []).join(' ')}`.toLowerCase();
  return keywords.filter((k) => k && hay.includes(k.toLowerCase()));
}
