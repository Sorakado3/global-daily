export interface HistoryQuote {
  text: string;      // 中文名句（如外文则中文译文）
  source: string;    // 出处，如 '《论语·子罕》' 或 '西塞罗《论演说家》'
  original?: string; // 外文原文（可选）
}

/** 开卷序章轮播的历史名句。出处均已核对，未收录网络误传之说。 */
export const QUOTES: HistoryQuote[] = [
  {
    text: '逝者如斯夫，不舍昼夜。',
    source: '《论语·子罕》',
  },
  {
    text: '朝闻道，夕死可矣。',
    source: '《论语·里仁》',
  },
  {
    text: '究天人之际，通古今之变，成一家之言。',
    source: '司马迁《报任安书》',
  },
  {
    text: '鉴前世之兴衰，考当今之得失。',
    source: '司马光《进资治通鉴表》',
  },
  {
    text: '欲知大道，必先为史。',
    source: '龚自珍《尊史》',
  },
  {
    text: '以铜为镜，可以正衣冠；以古为镜，可以知兴替；以人为镜，可以明得失。',
    source: '《旧唐书·魏徵传》',
  },
  {
    text: '疑今者察之古，不知来者视之往。',
    source: '《管子·形势解》',
  },
  {
    text: '路漫漫其修远兮，吾将上下而求索。',
    source: '屈原《离骚》',
  },
  {
    text: '人不能两次踏进同一条河流。',
    source: '赫拉克利特《论自然》（残篇 123）',
    original: 'No man ever steps in the same river twice.',
  },
  {
    text: '历史是生活的教师。',
    source: '西塞罗《论演说家》',
    original: 'Historia magistra vitae est.',
  },
  {
    text: '强者做其所能，弱者受其所必须。',
    source: '修昔底德《伯罗奔尼撒战争史》',
    original: 'the strong do what they can, and the weak suffer what they must.',
  },
  {
    text: '除非哲学家统治，否则城邦与个人都不能免于灾难。',
    source: '柏拉图《理想国》',
    original: 'Unless philosophers bear rule, States and individuals will have no rest from evil.',
  },
  {
    text: '他们劫掠、屠戮、窃取，却称之为帝国；他们制造一片荒芜，把它叫做和平。',
    source: '塔西佗《阿格里科拉传》',
    original: 'To plunder, butcher, steal, these things they misname empire: they make a desolation and call it peace.',
  },
  {
    text: '历史是多数人的罪行、愚蠢与不幸的记录。',
    source: '爱德华·吉本《罗马帝国衰亡史·序言》',
    original: 'the crimes, the follies, and the misfortunes of the majority.',
  },
  {
    text: '所谓历史，是存在于某个历史学家头脑中的对过去的某个版本。',
    source: 'E. H. 卡尔《历史是什么？》',
    original: "The 'past' is a version of the past which is contained in the mind of a particular historian.",
  },
];

/**
 * 随机取一条名句；尽量避开 avoid（同一条 text）。
 * 纯函数实现，不依赖任何浏览器 API。
 */
export function pickQuote(avoid?: string): HistoryQuote {
  if (QUOTES.length === 0) {
    throw new Error('QUOTES 不能为空');
  }
  const pool = avoid ? QUOTES.filter((q) => q.text !== avoid) : QUOTES;
  const list = pool.length > 0 ? pool : QUOTES;
  return list[Math.floor(Math.random() * list.length)];
}
