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

/** 15 个文明滤镜元数据：每个文明一套主色，冷暖青紫金各不相同（卡片/抽屉/自测题卡整体上色） */
export const FX_LIST: FxMeta[] = [
  { key: 'china', label: '中国 · 水墨', accent: '#b5322b', soft: 'rgba(181,50,43,.18)', deep: '#3b1512' },
  { key: 'japan', label: '日本 · 浮世绘', accent: '#1f6a96', soft: 'rgba(31,106,150,.16)', deep: '#0f3449' },
  { key: 'mesopotamia', label: '两河 · 泥板', accent: '#9a6430', soft: 'rgba(154,100,48,.18)', deep: '#4a2c12' },
  { key: 'egypt', label: '古埃及 · 莎草', accent: '#c1912a', soft: 'rgba(193,145,42,.20)', deep: '#57400c' },
  { key: 'islam', label: '波斯 · 星盘', accent: '#0f8177', soft: 'rgba(15,129,119,.16)', deep: '#09413b' },
  { key: 'india', label: '印度 · 贝叶', accent: '#cf6a1f', soft: 'rgba(207,106,31,.17)', deep: '#5c2c08' },
  { key: 'greece', label: '希腊 · 陶瓶', accent: '#c0563a', soft: 'rgba(192,86,58,.17)', deep: '#572414' },
  { key: 'rome', label: '罗马 · 碑铭', accent: '#6d3f95', soft: 'rgba(109,63,149,.16)', deep: '#301a45' },
  { key: 'medieval', label: '中世纪 · 花窗', accent: '#a03c6e', soft: 'rgba(160,60,110,.16)', deep: '#43182e' },
  { key: 'steppe', label: '草原 · 风沙', accent: '#a6823a', soft: 'rgba(166,130,58,.18)', deep: '#4a3a13' },
  { key: 'engraving', label: '近代欧洲 · 铜版', accent: '#3d6b5e', soft: 'rgba(61,107,94,.16)', deep: '#1c352e' },
  { key: 'maya', label: '美洲 · 石雕', accent: '#1c8a5c', soft: 'rgba(28,138,92,.16)', deep: '#0c3d28' },
  { key: 'andean', label: '安第斯 · 织纹', accent: '#c23b6e', soft: 'rgba(194,59,110,.16)', deep: '#4c1329' },
  { key: 'africa', label: '非洲 · 岩画', accent: '#8a4f2a', soft: 'rgba(138,79,42,.18)', deep: '#44220d' },
  { key: 'modern', label: '现代 · 铅印', accent: '#3d3a34', soft: 'rgba(61,58,52,.15)', deep: '#1c1a17' },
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
  [/阿克苏姆|埃塞俄比亚|努比亚|桑海|马里帝国|贝宁|斯瓦希里|祖鲁|非洲|撒哈拉|岩画|桑人/i, 'africa'],
  [/海地|加勒比|西印度|拉丁美洲/i, 'engraving'],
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
  europe: 'engraving',
  americas: 'africa',
  eurasia: 'engraving',
};

/** 课程 → 滤镜：先按课号，未命中再按朝代 / 标题关键词，最后按 lane 兜底 */
export function lessonFx(lesson: Pick<Lesson, 'lesson' | 'lane' | 'title' | 'dynasties' | 'fx'>): FxKey {
  if (lesson.fx && FX_LIST.some((f) => f.key === lesson.fx)) return lesson.fx as FxKey;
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
