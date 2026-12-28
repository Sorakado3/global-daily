#!/usr/bin/env node
/**
 * 世界晚报 · 零 token 更新器（RSS 汇总，不调用任何大模型）
 *
 * 用法：
 *   node scripts/update-from-rss.mjs [--date YYYY-MM-DD] [--force] [--dry-run] [--feeds URL,URL]
 *
 * 读取公开 RSS 源，汇总成当天的一期晚报：
 *   public/data/news/<date>.json    本期晚报正文
 *   public/data/news/index.json     期数索引（按日期倒序，最新在前）
 *
 * 环境变量：
 *   RSS_FEEDS        逗号或换行分隔的 RSS 地址，覆盖内置默认源
 *   RSS_MAX_ITEMS    简报最多条数（默认 24）
 *   RSS_TIMEOUT_MS   单个源超时毫秒数（默认 15000）
 *
 * 说明：
 *   - 只解析 RSS 2.0（<item>），不依赖任何第三方包，Node 22 自带 fetch 即可。
 *   - 不调用模型、不消耗任何 API 额度；内容为源站标题+摘要原文。
 *   - 没有可用的新条目时不会写文件，正常退出（退出码 0），不会让工作流变红。
 *   - atlas.json 的 todayPlaces 不动：本期没有自动地点数据，地图集「今日之地」
 *     会自动回退到 atlas.json 里上一次的 todayPlaces。
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');
const NEWS_DIR = path.join(PUBLIC_DATA, 'news');
const INDEX_FILE = path.join(NEWS_DIR, 'index.json');

/** 默认 RSS 源（可在 RSS_FEEDS 里覆盖）。优先选稳定、无需翻墙的中文源。 */
const DEFAULT_FEEDS = [
  'https://www.chinanews.com.cn/rss/scroll-news.xml',
  'https://www.chinanews.com.cn/rss/world.xml',
  'https://sspai.com/feed',
  'https://www.ithome.com/rss/',
];

const ALLOWED_FIELDS = ['国际', '军事', '财经', '金融', '科技', '社会', '体育', '文化'];

/** 按关键词给条目分类，分类范围与 generate-news.mjs 的 ALLOWED_FIELDS 保持一致 */
const FIELD_RULES = [
  ['军事', /军事|军队|国防|导弹|战机|军舰|军演|士兵|武装|空袭|袭击|停火|战争|军援|北约|巡航|火箭军|海军|空军|陆军/],
  ['体育', /体育|足球|篮球|排球|网球|乒乓|羽毛球|马拉松|奥运|亚运|世界杯|联赛|冠军|球队|球员|CBA|NBA|中超|英超|欧冠|全运会/],
  ['财经', /经济|财经|金融|股市|A股|港股|美股|基金|债券|汇率|央行|降息|加息|利率|通胀|GDP|CPI|PMI|财政|税收|关税|贸易|出口|进口|投资|消费|楼市|房价|房贷|银行|保险|期货|黄金|油价|营收|利润|财报|IPO|上市/],
  ['科技', /科技|AI|人工智能|大模型|芯片|半导体|手机|电脑|机器人|卫星|航天|火箭|量子|算法|数据|算力|云|系统|软件|App|苹果|华为|小米|荣耀|vivo|OPPO|特斯拉|新能源|电池|自动驾驶|GPT|DeepSeek|OpenAI|大疆|5G|6G|芯片|显卡|游戏/],
  ['文化', /文化|文学|作家|小说|诗歌|电影|影片|导演|电视剧|综艺|戏剧|音乐|演唱会|艺术|展览|博物馆|文物|考古|非遗|图书|出版|读书|节/],
  ['国际', /国际|外交部|大使|总统|总理|首相|外长|联合国|峰会|会谈|访问|制裁|大选|选举|协议|条约|边境|难民|冲突|G20|G7|北约|欧盟|东盟|华盛顿|白宫|克里姆林宫|东京|伦敦|巴黎|柏林|莫斯科|领导人|会晤|共识|联合声明|双边|多边|美军|袭击|打击|侵略|军方/],
  ['社会', /社会|天气|气温|降雨|降雪|台风|暴雨|洪水|地震|救援|消防|民警|警方|交警|法院|检察|案件|交通|铁路|高铁|航班|机场|医院|医疗|医保|疫苗|教育|学校|学生|教师|高考|考研|养老|社区|物业|招聘|就业|工资|社保|食品安全|市场监管|国务院|国办|全国人大|人大常委会|规划|纲要|方案|条例|办法|意见|通知|政策|改革|治理|立法|修法|草案/],
];

const log = (...a) => console.log(...a);
const warn = (...a) => console.warn(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷',
  deg: '°',
};

function decodeEntities(text) {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeChar(parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]+);/gi, (m, name) => {
      const hit = ENTITY_MAP[name.toLowerCase()];
      return hit != null ? hit : m;
    });
}

function safeChar(code) {
  try {
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  } catch {
    return '';
  }
}

/** 去掉 HTML 标签、脚本样式、多余空白，得到纯文本摘要（做两轮，兼容 HTML 被实体转义过的源） */
function cleanHtml(text) {
  let s = String(text ?? '');
  for (let i = 0; i < 2; i++) {
    s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
    s = s.replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' ').replace(/<[^>]+>/g, ' ');
    s = decodeEntities(s);
  }
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

function pickTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  if (!m) return '';
  let v = m[1].trim();
  const cdata = v.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  if (cdata) v = cdata[1];
  return v;
}

function trimBrief(text, max) {
  let s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  // 尽量在最后一个句末标点处收尾
  const m = cut.match(/^[\s\S]*[。！？!?；;]/);
  const base = m ? m[0] : cut;
  return base.replace(/[，、,：:\s]+$/, '') + '…';
}

function classify(fieldText, title, brief, fallback = '国际') {
  const field = String(fieldText || '').trim();
  if (ALLOWED_FIELDS.includes(field)) return field;
  for (const pass of [title, `${title} ${brief}`]) {
    for (const [name, re] of FIELD_RULES) {
      if (re.test(String(pass || ''))) return name;
    }
  }
  return fallback;
}

function normalizeKey(title) {
  return String(title || '')
    .replace(/\s+/g, '')
    .replace(/[，。、；：！？“”‘’"'（）()【】\[\]《》<>·—\-|｜]/g, '')
    .toLowerCase();
}

/** 标题字符二元组集合，用于判断两条新闻是不是同一事件的不同报道 */
function bigrams(title) {
  const s = normalizeKey(title);
  const set = new Set();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

function similarity(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const g of a) if (b.has(g)) inter++;
  return inter / (a.size + b.size - inter);
}

/** 同一事件最多保留一条（相似度 >= 阈值即视为同事件） */
function isSimilarToAny(set, selectedSets, threshold = 0.16) {
  for (const s of selectedSets) {
    if (similarity(set, s) >= threshold) return true;
  }
  return false;
}

/** 通用高频词不当作“事件词”，否则会把所有涉美/涉华新闻互相排掉 */
const STOP_BIGRAMS = new Set([
  '美国', '中国', '日本', '俄罗', '罗斯', '英国', '法国', '德国', '韩国', '朝鲜', '印度', '伊朗',
  '乌克', '克兰', '以色', '色列', '联合', '合国', '总统', '总理', '主席', '政府', '外交', '交部',
  '袭击', '打击', '军事', '军方', '发布', '宣布', '记者', '报道', '消息', '表示', '回应', '视频',
  '图片', '新闻', '国际', '社会', '经济', '财经', '科技', '市场', '公司', '专家', '分析', '评论',
  '观察', '最新', '今天', '今年', '特朗', '朗普', '拜登', '普京', '泽连', '连斯', '国家', '地区',
]);

/**
 * 找出本期标题里“反复出现的事件词”（在至少 4 条标题里出现的二元组），
 * 用来限制同一个热点事件塞满 24 条简报。
 */
function buildHotBigrams(candidates, minCount = 4) {
  const freq = new Map();
  for (const c of candidates) {
    for (const g of bigrams(c.title)) {
      if (STOP_BIGRAMS.has(g)) continue;
      freq.set(g, (freq.get(g) || 0) + 1);
    }
  }
  const hot = new Set();
  for (const [g, n] of freq) if (n >= minCount) hot.add(g);
  return hot;
}

/** 营销稿、软文、纯地方/会务/统战类短讯，不适合放进每天 24 条的晚报简报 */
const SOFT_RE =
  /到手价|促销|优惠|折扣|券后|限时|抢购|开售|预售|众筹|图赏|评测|上手|体验|曝光|渲染图|谍照|跑分|拆解|装机|双11|双12|618|广告|专题|推广|直播回放|表彰|座谈|通报会|书画|翰墨|同心|统战|工商联|民革|民盟|民建|民进|农工党|致公党|九三学社|台盟|进校园|街道|社区|县委|市委书记|县长|政协|调研|视察|慰问|揭牌|启动仪式|签约仪式|宣讲|主题教育|党课|党建|党支部|老干部|离退休|喜报|荣获|获评|招标|采购|预告|访谈|专访|社论|署名文章|学习贯彻|理论|党课|图集|组图|航拍|H5|悦读|夜读|荐读|书单|壁纸|表情包|好物|值得买|种草|开箱|众测|指南|手记|随想|闲谈|盘点|惊喜|福利|抽奖|特惠|榜单|推荐|攻略|体验官|上手玩|直降|首发|元起|自营|元：|文旅|诗和远方|作品展|绘画|书法|首映礼|落幕|启幕|惠民|展演|文化节|艺术节|非遗|宣传片|美食|风味|川菜|消费季|旅游|人权|蓝皮书|白皮书|研究会|乡村振兴|帮扶|援疆|援藏|志愿者|民俗|节庆/;

function isJunk(title, brief) {
  const t = String(title || '').trim();
  if (t.length < 6) return true;
  if (/^(广告|专题|推广|直播回放)/.test(t)) return true;
  if (/^[\d\s.]+$/.test(t)) return true;
  if (SOFT_RE.test(t)) return true;
  // 摘要明显是摘要模板/空壳的也跳过
  if (String(brief || '').length < 15) return true;
  return false;
}

/** 解析 RSS 2.0 文本，返回原始条目数组 */
function parseRss(xml) {
  const items = [];
  const blocks = String(xml).match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  for (const block of blocks) {
    const rawTitle = pickTag(block, 'title');
    const title = cleanHtml(rawTitle);
    if (!title) continue;
    const link = pickTag(block, 'link') || pickTag(block, 'guid');
    const desc = pickTag(block, 'description') || pickTag(block, 'content:encoded') || pickTag(block, 'encoded');
    const brief = cleanHtml(desc) || title;
    const category = cleanHtml(pickTag(block, 'category'));
    const pubDate = cleanHtml(pickTag(block, 'pubDate'));
    items.push({ title, link: link.trim(), brief, category, pubDate });
  }
  return items;
}

function parseArgs(argv) {
  const opts = { date: null, force: false, dryRun: false, feeds: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') opts.force = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--date') opts.date = argv[++i] || null;
    else if (a.startsWith('--date=')) opts.date = a.slice('--date='.length);
    else if (a === '--feeds') opts.feeds = argv[++i] || null;
    else if (a.startsWith('--feeds=')) opts.feeds = a.slice('--feeds='.length);
    else {
      warn(`未知参数：${a}（可用：--date YYYY-MM-DD / --force / --dry-run / --feeds URL,URL）`);
    }
  }
  if (opts.date && !/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) {
    throw new Error('--date 格式应为 YYYY-MM-DD');
  }
  return opts;
}

function shanghaiToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function cnDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${y}年${m}月${d}日`;
}

async function readJson(file) {
  const raw = await fs.readFile(file, 'utf8');
  return JSON.parse(raw);
}

async function writeJsonLike(file, data, indent) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(tmp, JSON.stringify(data, null, indent) + '\n', 'utf8');
  await fs.rename(tmp, file);
}

async function fetchFeed(url, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'user-agent':
          'Mozilla/5.0 (compatible; GlobalDailyRSS/1.0; +https://github.com/Sorakado3/global-daily)',
        accept: 'application/rss+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.8',
        'accept-language': 'zh-CN,zh;q=0.9,en;q=0.5',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const items = parseRss(text);
    if (!items.length) throw new Error('没有解析到 <item>（可能不是 RSS 2.0 源）');
    return items;
  } finally {
    clearTimeout(timer);
  }
}

/** 按 URL 判断源的类型：world 国际、tech 科技生活、general 综合 */
function feedKindOf(url, index) {
  const u = String(url).toLowerCase();
  if (/\/world|international|guoji|global|realtime\/world/.test(u)) return 'world';
  if (/sspai|ithome|36kr|solidot|cnbeta|huxiu|tech\b/i.test(u)) {
    // 只有在不是中新网这类综合站时才当科技源
    if (!/chinanews|people|xinhua|xinhuanet|cctv|chinadaily|thepaper/.test(u)) return 'tech';
  }
  if (index === 0) return 'general';
  if (index === 1) return 'world';
  return 'tech';
}

function scoreHeadline(it) {
  const hay = `${it.title} ${it.brief}`;
  let score = 0;
  if (it.feedKind === 'world') score += 4;
  else if (it.feedKind === 'general') score += 2;
  else score -= 3;
  const major =
    /国家|主席|总理|总统|首相|外交部|国防部|联合国|峰会|会谈|访问|宣布|决定|通过|协议|停火|袭击|空袭|地震|台风|洪水|事故|开幕|闭幕|选举|大选|制裁|央行|降息|加息|GDP|CPI|数据|发布|首次|突破|重大/g;
  const hits = hay.match(major);
  if (hits) score += Math.min(hits.length, 6);
  if (it.brief.length >= 30) score += 2;
  if (it.brief.length >= 60) score += 2;
  if (it.brief.length >= 100) score += 1;
  return score;
}

/** 简报排序分：国际/军事/财经/科技等硬新闻在前，科技生活源不抢占版面 */
function scoreWorth(it, field) {
  let s = 0;
  if (it.feedKind === 'world') s += 3;
  else if (it.feedKind === 'general') s += 1;
  if (['国际', '军事', '财经', '金融', '科技'].includes(field)) s += 2;
  if (it.brief.length >= 40) s += 1;
  if (it.brief.length >= 90) s += 1;
  return s;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dateStr = opts.date || shanghaiToday();
  const targetFile = path.join(NEWS_DIR, `${dateStr}.json`);
  const maxItems = Math.max(8, Number(process.env.RSS_MAX_ITEMS) || 24);
  const timeoutMs = Math.max(3000, Number(process.env.RSS_TIMEOUT_MS) || 15000);

  const envFeeds = (opts.feeds || process.env.RSS_FEEDS || '')
    .split(/[\n,，]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const feeds = envFeeds.length ? envFeeds : DEFAULT_FEEDS;

  log('== 世界晚报 · RSS 汇总（零 token） ==');
  log(`· 日期：${dateStr}（${cnDate(dateStr)}，Asia/Shanghai）`);
  log(`· 源：${feeds.length} 个${envFeeds.length ? '（来自 RSS_FEEDS / --feeds）' : '（内置默认源）'}`);

  const exists = await fs
    .access(targetFile)
    .then(() => true)
    .catch(() => false);
  if (exists && !opts.force) {
    log(`· ${dateStr}.json 已存在，跳过（要重新生成请加 --force）。`);
    return;
  }
  if (exists) log(`· ${dateStr}.json 已存在，因 --force 重新生成。`);

  // ---- 抓取 ----
  const collected = [];
  let okFeeds = 0;
  let order = 0;
  for (let i = 0; i < feeds.length; i++) {
    const url = feeds[i];
    try {
      const items = await fetchFeed(url, timeoutMs);
      okFeeds++;
      const host = safeHost(url);
      const kind = feedKindOf(url, i);
      log(`  [${i + 1}/${feeds.length}] ${host} → ${items.length} 条（${kind}）`);
      for (const it of items) collected.push({ ...it, source: host, feedIndex: i, feedKind: kind, order: order++ });
    } catch (err) {
      warn(`  [${i + 1}/${feeds.length}] ${safeHost(url)} 抓取失败：${err && err.message ? err.message : err}`);
    }
    if (i < feeds.length - 1) await sleep(400);
  }
  if (!okFeeds) {
    warn('· 所有 RSS 源都抓取失败，跳过本期生成（不写文件）。');
    return;
  }

  // ---- 去重、清洗、分类 ----
  const seen = new Set();
  const candidates = [];
  for (const it of collected) {
    if (isJunk(it.title, it.brief)) continue;
    const key = normalizeKey(it.title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    candidates.push(it);
  }
  log(`· 抓到 ${collected.length} 条，去重/过滤后 ${candidates.length} 条。`);

  if (candidates.length < 8) {
    warn(`· 有效条目不足（当前 ${candidates.length} 条，至少需要 8 条：1 头条 + 7 简报），跳过本期生成。`);
    return;
  }

  // ---- 分类 ----
  const withField = candidates.map((it) => ({
    it,
    field: classify(it.category, it.title, it.brief, it.feedKind === 'tech' ? '科技' : '国际'),
  }));

  // ---- 头条：国际/综合源 + 重大事件词 + 摘要信息量 ----
  const byHead = [...withField].sort(
    (a, b) => scoreHeadline(b.it) - scoreHeadline(a.it) || a.it.order - b.it.order,
  );
  const head = byHead[0].it;
  const headField = byHead[0].field;
  const headline = {
    id: 'H1',
    field: headField,
    title: head.title,
    brief: trimBrief(head.brief, 480),
    keywords_hint: [],
    extra: { timeline: [], stances: [], watch: [] },
  };

  // ---- 简报：按重要度排序，取前 maxItems 条 ----
  const rest = withField
    .filter((x) => x.it !== head && normalizeKey(x.it.title) !== normalizeKey(head.title))
    .sort((a, b) => scoreWorth(b.it, b.field) - scoreWorth(a.it, a.field) || a.it.order - b.it.order);
  const list = [];
  const selectedSets = [bigrams(head.title)];
  const hotBigrams = buildHotBigrams(candidates);
  const usedHot = new Set([...bigrams(head.title)].filter((g) => hotBigrams.has(g)));
  const maxTech = Math.min(8, Math.floor(maxItems / 3));
  let techCount = 0;
  for (const x of rest) {
    if (list.length >= maxItems) break;
    if (x.it.feedKind === 'tech') {
      if (techCount >= maxTech) continue; // 科技生活源最多占三分之一版面，保证综合/国际新闻为主
    }
    const bg = bigrams(x.it.title);
    if (isSimilarToAny(bg, selectedSets)) continue; // 同一事件只留一条，保证版面不全是同一条新闻
    const hb = [...bg].filter((g) => hotBigrams.has(g));
    if (hb.some((g) => usedHot.has(g))) continue; // 热点事件词已用过，换别的新闻
    hb.forEach((g) => usedHot.add(g));
    selectedSets.push(bg);
    if (x.it.feedKind === 'tech') techCount++;
    const field = ALLOWED_FIELDS.includes(x.field) ? x.field : '国际';
    list.push({
      id: `N${list.length + 1}`,
      field,
      title: x.it.title,
      brief: trimBrief(x.it.brief, 200),
      keywords_hint: [],
    });
  }
  if (list.length < 7) {
    warn(`· 简报不足（当前 ${list.length} 条，至少 7 条），跳过本期生成。`);
    return;
  }

  const issue = {
    date: cnDate(dateStr),
    headline,
    list,
    places: [],
  };

  log(`· 头条（${headField}）：${headline.title}`);
  log(`· 简报 ${list.length} 条。`);
  if (opts.dryRun) {
    log('· --dry-run：不写文件，仅预览。');
    console.log(JSON.stringify(issue, null, 2));
    return;
  }

  // ---- 写入本期晚报 ----
  await fs.mkdir(NEWS_DIR, { recursive: true });
  await writeJsonLike(targetFile, issue, 2);
  log(`· 已写入 ${path.relative(ROOT, targetFile)}`);

  // ---- 更新 news/index.json（与 generate-news.mjs 同一套规则） ----
  let index = [];
  try {
    const raw = await readJson(INDEX_FILE);
    if (Array.isArray(raw)) index = raw;
    else if (Array.isArray(raw?.issues)) index = raw.issues;
    else if (Array.isArray(raw?.items)) index = raw.items;
  } catch {
    log('· 没有读到 news/index.json，将新建。');
  }
  const sameDay = index.find((e) => e && e.date === dateStr);
  const maxIssue = index.reduce((m, e) => Math.max(m, Number(e.issue) || 0), 0);
  const issueNo = sameDay ? Number(sameDay.issue) || maxIssue + 1 : maxIssue + 1;
  const entry = {
    date: dateStr,
    issue: issueNo,
    field: issue.headline.field,
    title: issue.headline.title,
    file: `/data/news/${dateStr}.json`,
  };
  const nextIndex = index.filter((e) => e && e.date !== dateStr);
  nextIndex.push(entry);
  nextIndex.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  await writeJsonLike(INDEX_FILE, nextIndex, 2);
  log(`· 已更新 news/index.json（第 ${issueNo} 期，共 ${nextIndex.length} 期）。`);
  log('完成（RSS 汇总，未调用任何模型）。');
}

function safeHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

main().catch((err) => {
  console.error(`[异常] ${err && err.stack ? err.stack : err}`);
  process.exit(1);
});
