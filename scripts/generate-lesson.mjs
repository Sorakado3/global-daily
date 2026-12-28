#!/usr/bin/env node
/**
 * 世界历史长卷 · 生成新的一节历史课（编年卷）
 *
 * 用法：
 *   node scripts/generate-lesson.mjs [--count N] [--dry-run]
 *
 * 环境变量：
 *   DEEPSEEK_API_KEY / LLM_API_KEY   必填，OpenAI 兼容接口的 key
 *   LLM_BASE_URL                     可选，默认 https://api.deepseek.com/v1
 *   LLM_MODEL / DEEPSEEK_MODEL       可选，默认 deepseek-chat
 *
 * 产出：
 *   public/data/lessons/<N>.json   该课的完整版长文（FullArticle）
 *   public/data/timeline.json      lessons 数组追加一条（与现有条目同构）
 *   public/data/lessons/index.json available 追加一条
 *
 * 字段以 src/lib/data.ts 的 Lesson / FullArticle 为准，不发明前端不认识的字段。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DATA = path.join(ROOT, 'public', 'data');
const LESSONS_DIR = path.join(PUBLIC_DATA, 'lessons');
const LESSONS_INDEX = path.join(LESSONS_DIR, 'index.json');
const TIMELINE_FILE = path.join(PUBLIC_DATA, 'timeline.json');

function log(...args) {
  console.log(...args);
}

function fail(message) {
  console.error('[失败] ' + message);
  process.exit(1);
}

function parseArgs(argv) {
  const opts = { count: 1, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--count') {
      const v = argv[++i];
      if (!v) fail('--count 后面需要数字');
      opts.count = Number(v);
    } else if (a.startsWith('--count=')) {
      opts.count = Number(a.slice('--count='.length));
    } else if (a === '--dry-run') {
      opts.dryRun = true;
    } else {
      fail('未知参数：' + a + '（可用：--count N / --dry-run）');
    }
  }
  if (!Number.isInteger(opts.count) || opts.count < 1) {
    fail('--count 需要是 >= 1 的整数，当前为 ' + opts.count);
  }
  return opts;
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

function detectIndent(text) {
  let min = Infinity;
  for (const line of text.split('\n')) {
    const m = line.match(/^([ \t]+)\S/);
    if (m) {
      const n = m[1].length;
      if (n < min) min = n;
    }
  }
  return isFinite(min) ? min : 0;
}

async function atomicWrite(file, text) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  await fs.writeFile(tmp, text, 'utf8');
  try {
    await fs.rename(tmp, file);
  } catch {
    await fs.rm(file, { force: true });
    await fs.rename(tmp, file);
  }
}

async function writeJsonLike(file, data, fallbackIndent) {
  let indent = fallbackIndent;
  try {
    indent = detectIndent(await fs.readFile(file, 'utf8'));
  } catch {
    /* 文件不存在 */
  }
  const text = indent > 0 ? JSON.stringify(data, null, ' '.repeat(indent)) : JSON.stringify(data);
  await atomicWrite(file, text + '\n');
}

function extractJson(raw) {
  if (typeof raw !== 'string') return raw;
  const text = raw.trim();
  try {
    return JSON.parse(text);
  } catch {
    /* 继续 */
  }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      /* 继续 */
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
    const content = JSON.parse(text)?.choices?.[0]?.message?.content;
    if (!content) throw new Error('接口没有返回正文内容');
    return content;
  };
  try {
    log('  · 调用模型 ' + model + '…');
    return await doFetch(true);
  } catch (err) {
    const msg = String(err && err.message ? err.message : err);
    if (/response_format|json_object|unsupported|400/i.test(msg)) {
      log('  · 接口不接受 response_format，去掉后重试一次…');
      return await doFetch(false);
    }
    fail('调用模型失败：' + msg);
  }
  return '';
}

/** 以现有 timeline 条目为模板，只保留前端认识的字段 */
function normalizeTimelineEntry(obj, lessonNo, idPattern, lanes, periods) {
  const errors = [];
  const entry = {
    id: obj.id || idPattern,
    year: Number(obj.year),
    lane: String(obj.lane || ''),
    period: String(obj.period || ''),
    lesson: lessonNo,
    title: String(obj.title || '').trim(),
    summary: String(obj.summary || '').trim(),
    intro: String(obj.intro || '').trim(),
    advanced: String(obj.advanced || '').trim(),
    dimensions: Array.isArray(obj.dimensions) ? obj.dimensions.map((d) => String(d)) : [],
    dynasties: Array.isArray(obj.dynasties) ? obj.dynasties.map((d) => String(d)) : [],
    thought: String(obj.thought || '').trim(),
  };
  if (!entry.id) errors.push('缺少 id');
  if (!Number.isFinite(entry.year)) errors.push('year 必须是数字（0 表示公元 1 年）');
  if (!entry.title) errors.push('缺少 title');
  if (!entry.summary) errors.push('缺少 summary');
  if (!entry.intro) errors.push('缺少 intro');
  if (!entry.advanced) errors.push('缺少 advanced');
  if (!entry.thought) errors.push('缺少 thought');
  if (!entry.dimensions.length) errors.push('dimensions 至少 1 条');
  if (!entry.dynasties.length) errors.push('dynasties 至少 1 条');
  if (lanes.length && !lanes.includes(entry.lane)) {
    errors.push('lane 必须是现有 lane id 之一：' + lanes.join('、') + '（当前：' + entry.lane + '）');
  }
  if (periods.length && !periods.includes(entry.period)) {
    errors.push('period 必须是现有 period id 之一：' + periods.join('、') + '（当前：' + entry.period + '）');
  }
  return { errors, entry };
}

function normalizeArticle(obj, lessonNo, fallbackTitle) {
  const errors = [];
  const blocks = Array.isArray(obj.blocks) ? obj.blocks : [];
  const cleanBlocks = blocks
    .filter((b) => b && b.h && b.p)
    .map((b) => ({ h: String(b.h).trim(), p: String(b.p).trim() }));
  const article = {
    lesson: lessonNo,
    title: String(obj.title || fallbackTitle).trim(),
    blocks: cleanBlocks,
    images: [],
    thought: String(obj.thought || '').trim(),
  };
  if (!article.title) errors.push('article.title 缺失');
  if (article.blocks.length < 3) errors.push('article.blocks 至少需要 3 段（当前 ' + article.blocks.length + '）');
  if (!article.thought) errors.push('article.thought 缺失');
  return { errors, article };
}

function yearLabel(year) {
  if (year > 0) return '前' + year + '年';
  if (year === 0) return '公元1年';
  return '公元' + (1 - year) + '年';
}

function buildPrompt(ctx) {
  const lanes = ctx.lanes.map((l) => l.id + '（' + l.label.replace(/\s/g, '') + '）').join('、');
  const periods = ctx.periods.map((p) => p.id + '（' + p.label + ' ' + p.range + '）').join('、');
  const existing = ctx.existingTitles.map((t) => '- ' + t).join('\n');
  const years = ctx.existingYears.slice(-8).map((y) => yearLabel(y)).join('、');

  return [
    '你是「世界历史长卷」世界历史长卷的中文主编，正在为编年卷续写新的一课。',
    '',
    '这一课的基本信息：',
    '- 课号：第 ' + ctx.lessonNo + ' 课（id 用 ' + ctx.idPattern + '）',
    '- 时间：' + ctx.yearHint + '（year 字段用整数：公元前写正数，公元 1 年写 0，公元 N 年写 -(N-1)；这一课落在现有最后一课之后）',
    '- 领域 lane（只能用下面这些 id）：' + lanes,
    '- 时代 period（只能用下面这些 id）：' + periods,
    '- 最近几课的年份（不要撞车）：' + years,
    '',
    '已有的课程标题（不要重复、不要雷同）：',
    existing,
    '',
    '写作要求：',
    '1. 全部简体中文，客观准确，不要编造具体人名、数字或引语；不确定的事实要写得有分寸。',
    '2. 主题选一个真实存在、对今天有回响的历史事件或进程，落在上面的时间区间里。',
    '3. summary 一句话概括（约 60~90 字）；intro 面向普通读者（约 200~260 字，通俗、有画面感）；advanced 面向进阶读者（约 300~400 字，讲因果脉络、学界争议、当代回响）。',
    '4. thought 是一个开放性的课后思考题（约 40 字以内）。',
    '5. dimensions 给 3~4 个中文标签（如 政治 / 经济 / 科技 / 军事 / 宗教 / 社会 / 思想 / 国际关系）。',
    '6. dynasties 给 1~2 个该课相关的政权/文明/阶段中文名。',
    '7. article.blocks 写 5~7 段长文，每段有 h（小标题，如「政治 · 秩序的重构」）和 p（正文 250~400 字）。',
    '8. article.title 在 timeline 标题后面加上时间标注，例如「标题（约公元2025年）」；公元前的写「（约公元前300年）」。',
    '',
    '只输出一个 JSON 对象，不要输出解释文字，也不要用 Markdown 代码块包裹。JSON 结构：',
    '{',
    '  "timeline_entry": {',
    '    "id": "' + ctx.idPattern + '",',
    '    "year": -2024,',
    '    "lane": "europe",',
    '    "period": "modern",',
    '    "title": "课程标题（不含时间标注）",',
    '    "summary": "一句话概括",',
    '    "intro": "入门版正文",',
    '    "advanced": "进阶版正文",',
    '    "dimensions": ["政治", "科技"],',
    '    "dynasties": ["某政权"],',
    '    "thought": "课后思考题"',
    '  },',
    '  "article": {',
    '    "title": "课程标题（约公元2025年）",',
    '    "blocks": [{ "h": "小标题", "p": "正文" }],',
    '    "thought": "课后思考题"',
    '  }',
    '}',
  ].join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  log('== 历史课生成器 ==');
  log('· 计划生成 ' + opts.count + ' 课' + (opts.dryRun ? '（--dry-run，不写文件）' : ''));

  const timeline = await readJson(TIMELINE_FILE);
  const lanes = Array.isArray(timeline.lanes) ? timeline.lanes : [];
  const periods = Array.isArray(timeline.periods) ? timeline.periods : [];
  const lessons = Array.isArray(timeline.lessons) ? timeline.lessons : [];
  if (!lessons.length) fail('timeline.json 里没有 lessons，无法推断课号。');

  let lessonsIndex = null;
  try {
    lessonsIndex = await readJson(LESSONS_INDEX);
  } catch {
    log('· 没有读到 lessons/index.json，稍后按需新建。');
  }

  const maxLesson = lessons.reduce((m, l) => Math.max(m, Number(l.lesson) || 0), 0);
  const idTemplate = (lessons.find((l) => /^L\d+$/.test(l.id || '')) || {}).id || 'L01';
  const idPad = (idTemplate.match(/^L(\d+)$/) || [])[1]?.length || 2;
  const existingTitles = lessons.map((l) => l.title).filter(Boolean);
  const existingYears = lessons.map((l) => Number(l.year) || 0);
  const maxYear = existingYears.reduce((m, y) => Math.max(m, y), 0);

  const generated = [];

  for (let i = 0; i < opts.count; i++) {
    const lessonNo = maxLesson + 1 + i;
    const idPattern = 'L' + String(lessonNo).padStart(idPad, '0');
    log('· 生成第 ' + lessonNo + ' 课（' + idPattern + '）…');

    const yearHint =
      '公元 ' + (2021 + i) + ' 年前后（year 字段写 ' + -(2020 + i) + '，即公元 ' + (2021 + i) + ' 年）';
    const prompt = buildPrompt({
      lessonNo,
      idPattern,
      yearHint,
      lanes,
      periods,
      existingTitles,
      existingYears,
    });

    const raw = await callLLM(
      '你是一名严谨的中文历史写作者，擅长写面向普通读者的通史长文。只输出 JSON，不要多余解释。',
      prompt
    );

    let parsed;
    try {
      parsed = extractJson(raw);
    } catch (err) {
      fail('第 ' + lessonNo + ' 课：模型回复解析失败（' + err.message + '），未写入任何文件。');
    }

    const tlObj = parsed && parsed.timeline_entry ? parsed.timeline_entry : parsed;
    const artObj = parsed && parsed.article ? parsed.article : {};

    const tlCheck = normalizeTimelineEntry(tlObj || {}, lessonNo, idPattern, lanes.map((l) => l.id), periods.map((p) => p.id));
    const artCheck = normalizeArticle(artObj || {}, lessonNo, tlCheck.entry ? tlCheck.entry.title : '');
    const errors = [...tlCheck.errors, ...artCheck.errors];
    if (errors.length) {
      fail(
        '第 ' + lessonNo + ' 课校验未通过，未写入任何文件：\n  - ' + errors.join('\n  - ')
      );
    }

    const entry = tlCheck.entry;
    entry.id = idPattern;
    entry.lesson = lessonNo;

    log('  · 标题：' + entry.title + '（' + yearLabel(entry.year) + '）');
    generated.push({ entry, article: artCheck.article });

    if (opts.dryRun) {
      console.log(JSON.stringify({ timeline_entry: entry, article: artCheck.article }, null, 2));
    }
  }

  if (opts.dryRun) {
    log('· --dry-run：不写文件，仅预览。');
    return;
  }

  for (const g of generated) {
    const file = path.join(LESSONS_DIR, g.entry.lesson + '.json');
    await atomicWrite(file, JSON.stringify(g.article, null, 2) + '\n');
    log('· 已写入 ' + path.relative(ROOT, file));
  }

  // ---- timeline.json：追加 lessons 条目（保持原顺序，新课排在最后） ----
  const nextLessons = lessons.concat(generated.map((g) => g.entry));
  timeline.lessons = nextLessons;
  await writeJsonLike(TIMELINE_FILE, timeline, 1);
  log('· 已更新 timeline.json（现在共 ' + nextLessons.length + ' 课）。');

  // ---- lessons/index.json：available 追加 ----
  if (lessonsIndex && Array.isArray(lessonsIndex.available)) {
    const available = lessonsIndex.available.filter((a) => generated.every((g) => a.lesson !== g.entry.lesson));
    for (const g of generated) {
      available.push({ lesson: g.entry.lesson, title: g.article.title });
    }
    available.sort((a, b) => (a.lesson || 0) - (b.lesson || 0));
    lessonsIndex.available = available;
    await writeJsonLike(LESSONS_INDEX, lessonsIndex, 1);
    log('· 已更新 lessons/index.json（available 共 ' + available.length + ' 条）。');
  } else if (!lessonsIndex) {
    const fresh = { available: generated.map((g) => ({ lesson: g.entry.lesson, title: g.article.title })) };
    await writeJsonLike(LESSONS_INDEX, fresh, 1);
    log('· 已新建 lessons/index.json。');
  } else {
    log('· lessons/index.json 里没有 available 数组，跳过索引更新（内容已写入 lessons/<N>.json 与 timeline.json）。');
  }

  log('完成。');
}

main().catch((err) => {
  console.error('[异常] ' + (err && err.stack ? err.stack : err));
  process.exit(1);
});
