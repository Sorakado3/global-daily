import type { CivNode, Lesson } from './data';

export type FxKey =
  | 'china' | 'japan' | 'mesopotamia' | 'egypt' | 'islam' | 'india'
  | 'greece' | 'rome' | 'medieval' | 'steppe' | 'engraving'
  | 'maya' | 'andean' | 'africa' | 'modern';

export interface FxMeta {
  key: FxKey;
  label: string;
  accent: string;
  soft: string;
  deep: string;
}

/** 15 个文明滤镜元数据：墨 / 纸 / 朱 / 金 / 靛 / 玉 的低饱和配色 */
export const FX_LIST: FxMeta[] = [
  { key: 'china', label: '中国 · 水墨', accent: '#b5322b', soft: 'rgba(181,50,43,.12)', deep: '#1c1a17' },
  { key: 'japan', label: '日本 · 浮世绘', accent: '#2f5876', soft: 'rgba(47,88,118,.12)', deep: '#1d3648' },
  { key: 'mesopotamia', label: '两河 · 泥板', accent: '#8a5a2b', soft: 'rgba(138,90,43,.14)', deep: '#5b3a1c' },
  { key: 'egypt', label: '古埃及 · 莎草', accent: '#b8860b', soft: 'rgba(184,134,11,.14)', deep: '#7a5a08' },
  { key: 'islam', label: '波斯 · 星盘', accent: '#2e6f6b', soft: 'rgba(46,111,107,.13)', deep: '#1f4a47' },
  { key: 'india', label: '印度 · 贝叶', accent: '#7a6a2c', soft: 'rgba(122,106,44,.14)', deep: '#54481c' },
  { key: 'greece', label: '希腊 · 陶瓶', accent: '#a4472c', soft: 'rgba(164,71,44,.13)', deep: '#6e2d1b' },
  { key: 'rome', label: '罗马 · 碑铭', accent: '#7a6b52', soft: 'rgba(122,107,82,.14)', deep: '#4e4333' },
  { key: 'medieval', label: '中世纪 · 花窗', accent: '#6e3b52', soft: 'rgba(110,59,82,.13)', deep: '#452333' },
  { key: 'steppe', label: '草原 · 风沙', accent: '#9a7430', soft: 'rgba(154,116,48,.14)', deep: '#644a1c' },
  { key: 'engraving', label: '近代欧洲 · 铜版', accent: '#3f5a52', soft: 'rgba(63,90,82,.13)', deep: '#263834' },
  { key: 'maya', label: '美洲 · 石雕', accent: '#8a3b2e', soft: 'rgba(138,59,46,.13)', deep: '#57241b' },
  { key: 'andean', label: '安第斯 · 织纹', accent: '#a06a2c', soft: 'rgba(160,106,44,.14)', deep: '#66421a' },
  { key: 'africa', label: '非洲 · 岩画', accent: '#9a5a2a', soft: 'rgba(154,90,42,.14)', deep: '#5f3616' },
  { key: 'modern', label: '现代 · 铅印', accent: '#3b3832', soft: 'rgba(59,56,50,.12)', deep: '#1c1a17' },
];

const FX_MAP: Record<FxKey, FxMeta> = FX_LIST.reduce((acc, m) => {
  acc[m.key] = m;
  return acc;
}, {} as Record<FxKey, FxMeta>);

/** 取滤镜元数据；未知 key 兜底为 modern，绝不返回 undefined */
export function fxMeta(key: FxKey): FxMeta {
  return FX_MAP[key] ?? FX_MAP.modern;
}

/** 42 课 → 文明滤镜 */
export const LESSON_FX: Record<number, FxKey> = {
  1: 'china',
  2: 'mesopotamia',
  3: 'egypt',
  4: 'mesopotamia',
  5: 'egypt',
  6: 'mesopotamia',
  7: 'china',
  8: 'mesopotamia',
  9: 'egypt',
  10: 'china',
  11: 'china',
  12: 'greece',
  13: 'china',
  14: 'china',
  15: 'china',
  16: 'greece',
  17: 'islam',
  18: 'greece',
  19: 'greece',
  20: 'china',
  21: 'china',
  22: 'rome',
  23: 'china',
  24: 'medieval',
  25: 'china',
  26: 'islam',
  27: 'china',
  28: 'steppe',
  29: 'medieval',
  30: 'china',
  31: 'engraving',
  32: 'china',
  33: 'engraving',
  34: 'china',
  35: 'japan',
  36: 'engraving',
  37: 'china',
  38: 'china',
  39: 'china',
  40: 'engraving',
  41: 'modern',
  42: 'modern',
};

/** atlas.json 的 26 个文明 id → 文明滤镜 */
export const CIV_FX: Record<string, FxKey> = {
  sumer: 'mesopotamia',
  egypt: 'egypt',
  indus: 'india',
  shang: 'china',
  zhou: 'china',
  persia: 'islam',
  athens: 'greece',
  rome: 'rome',
  qin: 'china',
  han: 'china',
  maurya: 'india',
  sasan: 'islam',
  gupta: 'india',
  tang: 'china',
  arab: 'islam',
  frank: 'medieval',
  song: 'china',
  mongol: 'steppe',
  ming: 'china',
  ottoman: 'islam',
  iberia: 'engraving',
  uk: 'engraving',
  qing: 'china',
  usa: 'modern',
  ussr: 'modern',
  china: 'china',
};

/** 关键词兜底：朝代 / 标题 / 名称里出现的主题词 → 滤镜 */
const HINTS: Array<[RegExp, FxKey]> = [
  [/埃及|法老|金字塔|尼罗|象形/i, 'egypt'],
  [/苏美尔|巴比伦|两河|楔形|阿卡德|乌尔|汉谟拉比|美索不达米亚|泥板/i, 'mesopotamia'],
  [/波斯|阿拉伯|伊斯兰|阿拔斯|奥斯曼|萨珊|星盘/i, 'islam'],
  [/印度|孔雀|笈多|佛|恒河|天竺|贝叶|曼陀罗/i, 'india'],
  [/希腊|雅典|斯巴达|城邦|亚历山大|荷马|爱琴海|陶瓶|奥林匹斯/i, 'greece'],
  [/罗马|拜占庭|拉丁|凯撒|元老院|拱券/i, 'rome'],
  [/蒙古|草原|突厥|帖木儿|游牧/i, 'steppe'],
  [/日本|明治|大和|武士|浮世|和服/i, 'japan'],
  [/玛雅|中美洲|阿兹特克/i, 'maya'],
  [/安第斯|印加|织纹|梯田/i, 'andean'],
  [/非洲|撒哈拉|岩画|桑人/i, 'africa'],
  [/中世纪|封建|教会|修道|十字军|黑死病|查理曼|加洛林|花窗|哥特/i, 'medieval'],
  [/大航海|工业革命|启蒙|印刷|文艺复兴|科学革命|蒸汽|活字|铜版|航海/i, 'engraving'],
  [/当代|现代|疫情|信息化|全球化|改革开放|冷战|解体|互联网|铅印/i, 'modern'],
  [/中国|华夏|汉|唐|宋|明|清|秦|周|商|夏|王朝|丝绸|水墨/i, 'china'],
];

function hintOf(text: string): FxKey | undefined {
  for (const [re, key] of HINTS) {
    if (re.test(text)) return key;
  }
  return undefined;
}

const LANE_FX: Record<string, FxKey> = {
  china: 'china',
  west: 'mesopotamia',
  eurasia: 'engraving',
};

/** 课程 → 滤镜：先按课号，未命中再按朝代 / 标题关键词，最后按 lane 兜底 */
export function lessonFx(lesson: Pick<Lesson, 'lesson' | 'lane' | 'title' | 'dynasties'>): FxKey {
  const byNumber = LESSON_FX[lesson.lesson];
  if (byNumber) return byNumber;

  const dynText = (lesson.dynasties ?? []).join(' ');
  const hint = hintOf(`${dynText} ${lesson.title ?? ''}`);
  if (hint) return hint;

  const laneHint = hintOf(lesson.lane ?? '');
  if (laneHint) return laneHint;

  return LANE_FX[lesson.lane] ?? 'modern';
}

/** 文明 → 滤镜：先按 id，未命中再按名称关键词，最终默认 modern */
export function civFx(civ: Pick<CivNode, 'id' | 'name'>): FxKey {
  const byId = CIV_FX[civ.id];
  if (byId) return byId;

  const hint = hintOf(`${civ.name ?? ''} ${civ.id ?? ''}`);
  if (hint) return hint;

  return 'modern';
}
