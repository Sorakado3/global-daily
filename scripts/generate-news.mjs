#!/usr/bin/env node
/**
 * 世界历史长卷 · 生成当期「世界晚报」内容
 *
 * 用法：
 *   node scripts/generate-news.mjs [--date YYYY-MM-DD] [--force] [--dry-run]
 *
 * 环境变量：
 *   DEEPSEEK_API_KEY / LLM_API_KEY   必填，OpenAI 兼容接口的 key
 *   LLM_BASE_URL                     可选，默认 https://api.deepseek.com/v1
 *   LLM_MODEL / DEEPSEEK_MODEL       可选，默认 deepseek-chat
 *
 * 产出（都是原子写入，不会留下半个文件）：
 *   public/data/news/<date>.json    本期晚报正文
 *   public/data/news/index.json     期数索引（按日期倒序，最新在前）
 *   public/data/atlas.json          todayPlaces 同步为本期地点
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');
const NEWS_DIR = path.join(PUBLIC_DATA, 'news');
const INDEX_FILE = path.join(NEWS_DIR, 'index.json');
const ATLAS_FILE = path.join(PUBLIC_DATA, 'atlas.json');
const TIMELINE_FILE = path.join(PUBLIC_DATA, 'timeline.json');

const ALLOWED_FIELDS = ['国际', '军事', '财经', '金融', '科技', '社会', '体育', '文化'];

function log(...args) {
  console.log(...args);
}

function fail(message) {
  console.error('[失败] ' + message);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { date: null, force: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') {
      opts.force = true;
    } else if (a === '--dry-run') {
      opts.dryRun = true;
    } else if (a === '--date') {
      const v = argv[++i];
      if (!v) fail('--date 后面需要 YYYY-MM-DD 参数');
      opts.date = v;
    } else if (a.startsWith('--date=')) {
      opts.date = a.slice('--date='.length);
    } else {
      fail('未知参数：' + a + '（可用：--date YYYY-MM-DD / --force / --dry-run）');
    }
  }
  if (opts.date && !/^\d{4}-\d{2}-\d{2}$/.test(opts.date)) {
    fail('日期格式应为 YYYY-MM-DD，当前为：' + opts.date);
  }
  return opts;
}

/** 按 Asia/Shanghai 取今天 */
function shanghaiToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function weekdayOf(dateStr) {
  const d = new Date(dateStr + 'T12:00:00+08:00');
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', weekday: 'long' }).format(d);
}

function cnDate(dateStr) {
  const parts = dateStr.split('-');
  return parts[0] + '年' + Number(parts[1]) + '月' + Number(parts[2]) + '日';
}

async function readJson(file) {
  const text = await fs.readFile(file, 'utf8');
  return JSON.parse(text);
}

/** 猜测原文件的缩进宽度（0 表示原本就是压缩成一行的 JSON） */
function detectIndent(text) {
  let min = Infinity;
  for (const line of text.split('\n')) {
    const m = line.match(/^([ \t]+)\S/);
    if (m) {
      const n = m[1].length;
      if (n < min) min = n;
    }
  }
  if (!isFinite(min)) return 0;
  return min;
}

async function atomicWrite(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  await fs.writeFile(tmp, text, 'utf8');
  try {
    await fs.rename(tmp, file);
  } catch (err) {
    // Windows 上偶尔会因目标存在而失败，退一步先删再改名
    await fs.rm(file, { force: true });
    await fs.rename(tmp, file);
    void err;
  }
}

async function writeJsonLike(file, data, fallbackIndent) {
  let indent = fallbackIndent;
  try {
    indent = detectIndent(await fs.readFile(file, 'utf8'));
  } catch {
    /* 文件不存在，用默认缩进 */
  }
  const text = indent > 0 ? JSON.stringify(data, null, ' '.repeat(indent)) : JSON.stringify(data);
  await atomicWrite(file, text + '\n');
}

/** 从模型回复里提取 JSON：优先直接 parse，其次剥掉 ```json 代码块 */
function extractJson(raw) {
  if (typeof raw !== 'string') return raw;
  const text = raw.trim();
  try {
    return JSON.parse(text);
  } catch {
    /* 继续尝试 */
  }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    const body = fence[1].trim();
    try {
      return JSON.parse(body);
    } catch {
      /* 继续尝试 */
    }
  }
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first !== -1 && last > first) {
    try {
      return JSON.parse(text.slice(first, last + 1));
    } catch {
      /* 落到抛错 */
    }
  }
  throw new Error('模型回复不是合法 JSON');
}

async function callLLM(systemPrompt, userPrompt) {
  const base = (process.env.LLM_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
  const model = process.env.DEEPSEEK_MODEL || process.env.LLM_MODEL || 'deepseek-chat';
  const key = process.env.DEEPSEEK_API_KEY || process.env.LLM_API_KEY;
  if (!key) {
    fail(
      '没有找到 API key。请先设置环境变量 DEEPSEEK_API_KEY（或 LLM_API_KEY），' +
        '例如：set DEEPSEEK_API_KEY=sk-xxx（Windows）或 export DEEPSEEK_API_KEY=sk-xxx（macOS/Linux）。'
    );
  }
  const url = base + '/chat/completions';
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];

  const doFetch = async (withJsonMode) => {
    const body = { model, messages, temperature: 0.7, max_tokens: 8000 };
    if (withJsonMode) body.response_format = { type: 'json_object' };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText + '：' + text.slice(0, 400));
    const json = JSON.parse(text);
    const content = json?.choices?.[0]?.message?.content;
    if (!content) throw new Error('接口没有返回正文内容');
    return content;
  };

  try {
    log('· 调用模型 ' + model + '（' + url + '）…');
    return await doFetch(true);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/response_format|json_object|unsupported|400/i.test(msg)) {
      log('· 接口不接受 response_format，去掉后重试一次…');
      return await doFetch(false);
    }
    fail('调用模型失败：' + msg);
  }
  return '';
}

/** 校验并补齐模型输出，字段以 src/lib/data.ts 的 IssueData 为准 */
function normalizeIssue(obj, dateStr) {
  const errors = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { errors: ['根节点不是 JSON 对象'], issue: null };
  }

  const headline = obj.headline && typeof obj.headline === 'object' ? obj.headline : null;
  if (!headline) errors.push('缺少 headline');
  else {
    if (!headline.title) errors.push('headline.title 缺失');
    if (!headline.brief) errors.push('headline.brief 缺失');
    if (!headline.field) errors.push('headline.field 缺失');
  }

  const list = Array.isArray(obj.list) ? obj.list : null;
  if (!list) errors.push('缺少 list');
  else if (list.length < 7) errors.push('list 至少需要 7 条，当前 ' + list.length + ' 条');

  const places = obj.places == null ? [] : obj.places;
  if (!Array.isArray(places)) errors.push('places 必须是数组');

  if (errors.length) return { errors, issue: null };

  const extra = headline.extra && typeof headline.extra === 'object' ? headline.extra : {};
  const cleanList = list.map((it, i) => ({
    id: it.id || 'N' + (i + 1),
    field: it.field || '国际',
    title: String(it.title || '').trim(),
    brief: String(it.brief || '').trim(),
    keywords_hint: Array.isArray(it.keywords_hint) ? it.keywords_hint.filter(Boolean) : [],
  }));
  const cleanPlaces = places
    .filter((p) => p && p.name != null)
    .map((p) => ({
      name: String(p.name),
      lon: Number(p.lon),
      lat: Number(p.lat),
      news: String(p.news || ''),
      source: p.source || cnDate(dateStr) + ' 晚报',
      lesson: p.lesson || '',
      linkText: p.linkText || '',
    }));

  const issue = {
    date: cnDate(dateStr),
    headline: {
      id: headline.id || 'H1',
      field: headline.field,
      title: String(headline.title).trim(),
      brief: String(headline.brief).trim(),
      keywords_hint: Array.isArray(headline.keywords_hint) ? headline.keywords_hint.filter(Boolean) : [],
      extra: {
        timeline: Array.isArray(extra.timeline)
          ? extra.timeline.map((t) => ({ t: String(t.t || ''), desc: String(t.desc || '') }))
          : [],
        stances: Array.isArray(extra.stances)
          ? extra.stances.map((s) => ({ who: String(s.who || ''), stance: String(s.stance || '') }))
          : [],
        watch: Array.isArray(extra.watch) ? extra.watch.map((w) => String(w)) : [],
      },
    },
    list: cleanList,
    places: cleanPlaces,
  };

  if (!issue.headline.extra.timeline.length) errors.push('headline.extra.timeline 为空');
  if (!issue.headline.extra.stances.length) errors.push('headline.extra.stances 为空');
  if (!issue.headline.extra.watch.length) errors.push('headline.extra.watch 为空');
  return { errors, issue };
}

async function loadRecentTitles(index) {
  const recent = [...index].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3);
  const lines = [];
  for (const entry of recent) {
    try {
      const file = path.join(NEWS_DIR, path.basename(entry.file || entry.date + '.json'));
      const data = await readJson(file);
      if (data && data.headline && data.headline.title) {
        lines.push('- ' + entry.date + '：' + data.headline.title);
      }
    } catch {
      /* 读不到就跳过 */
    }
  }
  return lines;
}

async function loadLessonCatalog() {
  try {
    const tl = await readJson(TIMELINE_FILE);
    const lessons = Array.isArray(tl.lessons) ? tl.lessons : [];
    return lessons.map((l) => (l.id ? l.id + ' ' + (l.title || '') : '')).filter(Boolean);
  } catch {
    return [];
  }
}

function buildPrompt(dateStr, recentTitles, lessonCatalog) {
  const avoid =
    recentTitles.length > 0
      ? '严禁重复下面这些最近 3 期已经写过的头条事件（必须换新事件或新角度）：\n' + recentTitles.join('\n')
      : '这是第一期晚报，可以自由选择最有新闻价值的事件。';
  const catalog =
    lessonCatalog.length > 0
      ? '\n可用课程 id 与标题（places.lesson 只能从这里面选，linkText 要和该课主题相关）：\n' +
        lessonCatalog.join('\n')
      : '';

  return [
    '你是「世界历史长卷」的中文新闻主编。请为 ' + cnDate(dateStr) + '（' + weekdayOf(dateStr) + '）编写这一期《世界晚报》。',
    '',
    '写作要求：',
    '1. 全部使用简体中文，客观中立、克制，不用夸张形容词，不做价值评判。',
    '2. 标题不超过 40 字，信息量足，不要以问号结尾。',
    '3. 头条 brief 350~500 字：先交代事实（时间、地点、人物、数字），再补 1~2 句背景，最后用「解说：」开头写 1~2 句客观解读；结尾可用「配图建议：」写一句配图建议。',
    '4. 每条简讯 brief 100~180 字：事实为主，结尾用「解说：」写 1 句解释。',
    '5. field 只能取：' + ALLOWED_FIELDS.join('、') + '。',
    '6. 头条选当天最重要的国际事件；简报至少 7 条（建议 10 条），尽量覆盖不同领域。',
    avoid,
    catalog,
    '',
    '只输出一个 JSON 对象，不要输出任何解释文字，也不要用 Markdown 代码块包裹。JSON 结构：',
    '{',
    '  "date": "' + cnDate(dateStr) + '",',
    '  "headline": {',
    '    "id": "H1",',
    '    "field": "国际",',
    '    "title": "……",',
    '    "brief": "……",',
    '    "keywords_hint": ["关键词", "关键词"],',
    '    "extra": {',
    '      "timeline": [{ "t": "12月26日", "desc": "发生了什么" }],',
    '      "stances": [{ "who": "某方", "stance": "该方公开表态" }],',
    '      "watch": ["接下来关注什么"]',
    '    }',
    '  },',
    '  "list": [',
    '    { "id": "N1", "field": "军事", "title": "……", "brief": "……", "keywords_hint": ["……"] }',
    '  ],',
    '  "places": [',
    '    { "name": "东京", "lon": 139.7, "lat": 35.7, "news": "与本期相关的一句话新闻", "source": "' +
      cnDate(dateStr) +
      ' 晚报", "lesson": "L35", "linkText": "一句话把此地与该课的历史联系起来" }',
    '  ]',
    '}',
    '',
    '补充要求：',
    '- extra.timeline 写 3~5 个时间节点（t 用「12月26日」这类表述，desc 写发生了什么）。',
    '- extra.stances 写 3~4 个相关方（who）与立场（stance）。',
    '- extra.watch 写 3 条「接下来关注什么」。',
    '- places 写 3~5 个地点：name 用中文常用名；lon/lat 用十进制度数（东经/北纬为正，西经/南纬为负）；news 一句话；lesson 从上面课程 id 中选；linkText 40 字以内。',
    '- 所有内容都要写成真实可信的当日新闻，不要编造具体的人名、数字或引语；如果拿不准最新事实，就选更稳妥的事件。',
  ].join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dateStr = opts.date || shanghaiToday();
  const targetFile = path.join(NEWS_DIR, dateStr + '.json');

  log('== 世界晚报生成器 ==');
  log('· 日期：' + dateStr + '（' + weekdayOf(dateStr) + '，Asia/Shanghai）');

  const exists = await fs
    .access(targetFile)
    .then(() => true)
    .catch(() => false);
  if (exists && !opts.force) {
    log('· ' + dateStr + '.json 已存在，跳过（要重新生成请加 --force）。');
    return;
  }
  if (exists) log('· ' + dateStr + '.json 已存在，因 --force 重新生成。');

  let index = [];
  try {
    const raw = await readJson(INDEX_FILE);
    if (Array.isArray(raw)) index = raw;
    else if (Array.isArray(raw?.issues)) index = raw.issues;
    else if (Array.isArray(raw?.items)) index = raw.items;
  } catch {
    log('· 没有读到 news/index.json，将新建。');
  }

  const recentTitles = await loadRecentTitles(index);
  const lessonCatalog = await loadLessonCatalog();

  const systemPrompt =
    '你是一名严谨的中文新闻编辑，擅长把当天的国际大事整理成结构化的晚报 JSON。只输出 JSON，不要多余解释。';
  const userPrompt = buildPrompt(dateStr, recentTitles, lessonCatalog);
  const raw = await callLLM(systemPrompt, userPrompt);

  let parsed;
  try {
    parsed = extractJson(raw);
  } catch (err) {
    fail('模型回复解析失败：' + err.message + '\n原始回复（截断 500 字）：' + String(raw).slice(0, 500));
  }

  const { errors, issue } = normalizeIssue(parsed, dateStr);
  if (errors.length) {
    fail('生成的 JSON 缺少必填字段，未写入任何文件：\n  - ' + errors.join('\n  - '));
  }
  if (!issue.list.length) fail('list 为空，未写入文件。');

  log('· 头条：' + issue.headline.title);
  log('· 简报 ' + issue.list.length + ' 条，地点 ' + issue.places.length + ' 个。');

  if (opts.dryRun) {
    log('· --dry-run：不写文件，仅预览。');
    console.log(JSON.stringify(issue, null, 2));
    return;
  }

  await atomicWrite(targetFile, JSON.stringify(issue, null, 2) + '\n');
  log('· 已写入 ' + path.relative(ROOT, targetFile));

  // ---- 更新 news/index.json（按日期倒序，最新在前） ----
  // 同一天重新生成时沿用原来的期号，只有全新日期才递增。
  const sameDay = index.find((e) => e && e.date === dateStr);
  const maxIssue = index.reduce((m, e) => Math.max(m, Number(e.issue) || 0), 0);
  const issueNo = sameDay ? Number(sameDay.issue) || maxIssue + 1 : maxIssue + 1;
  const entry = {
    date: dateStr,
    issue: issueNo,
    field: issue.headline.field,
    title: issue.headline.title,
    file: '/data/news/' + dateStr + '.json',
  };
  const nextIndex = index.filter((e) => e && e.date !== dateStr);
  nextIndex.push(entry);
  nextIndex.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  await writeJsonLike(INDEX_FILE, nextIndex, 2);
  log('· 已更新 news/index.json（第 ' + issueNo + ' 期，共 ' + nextIndex.length + ' 期）。');

  // ---- 同步 atlas.json 的 todayPlaces ----
  // atlas.json 结构：{ periods, map, linkTypes, civs, links, eras, todayPlaces }，
  // todayPlaces 与 IssueData.places 同构（name/lon/lat/news/source/lesson/linkText）。
  if (issue.places.length > 0) {
    try {
      const atlas = await readJson(ATLAS_FILE);
      if (atlas && typeof atlas === 'object' && Array.isArray(atlas.todayPlaces)) {
        atlas.todayPlaces = issue.places;
        await writeJsonLike(ATLAS_FILE, atlas, 1);
        log('· 已同步 atlas.json 的 todayPlaces（' + issue.places.length + ' 个地点）。');
      } else {
        log('· atlas.json 里没有 todayPlaces 数组，跳过地图坐标同步。');
      }
    } catch (err) {
      log('· atlas.json 更新失败（不影响新闻文件）：' + (err && err.message ? err.message : err));
    }
  } else {
    log('· 本期没有地点，跳过 atlas.json 更新。');
  }

  log('完成。');
}

main().catch((err) => {
  console.error('[异常] ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
