import type { TermRef } from './data';

export interface TermPart {
  text: string;
  term?: TermRef;
}

/**
 * 把一段正文切成「普通文字 / 术语」片段：
 * - 长词优先（“圣洛伦索”优先于“圣洛伦索文化”里的短词），不嵌套；
 * - 不做大小写或全半角归一，术语由数据生成时保证与原文一致。
 */
export function splitTerms(text: string, terms: TermRef[]): TermPart[] {
  const valid = (terms ?? []).filter((t) => t && t.term && text.includes(t.term));
  if (!valid.length) return [{ text }];
  const sorted = [...valid].sort((a, b) => b.term.length - a.term.length);
  const escaped = sorted.map((t) => t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(${escaped.join('|')})`, 'g');
  const byTerm = new Map(sorted.map((t) => [t.term, t]));
  const out: TermPart[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ text: text.slice(last, idx) });
    out.push({ text: m[0], term: byTerm.get(m[0]) });
    last = idx + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length ? out : [{ text }];
}
