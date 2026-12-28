export type Level = 'intro' | 'advanced';

const PFX = 'hqd:v2:';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PFX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PFX + key, JSON.stringify(value));
  } catch {
    /* 隐私模式或存储已满时静默降级 */
  }
}

export function loadSet(key: 'learned' | 'favs'): Set<string> {
  const arr = read<string[]>(key, []);
  return new Set(Array.isArray(arr) ? arr : []);
}

export function saveSet(key: 'learned' | 'favs', set: Set<string>) {
  write(key, [...set]);
}

export function getLevel(): Level {
  return read<Level>('level', 'intro') === 'advanced' ? 'advanced' : 'intro';
}

export function setLevel(level: Level) {
  write('level', level);
}

export function getKeywords(): string[] {
  const arr = read<string[]>('keywords', []);
  return Array.isArray(arr) ? arr : [];
}

export function saveKeywords(list: string[]) {
  write('keywords', list);
}

export function getRate(): number {
  const r = read<number>('rate', 1);
  return [0.8, 1, 1.25].includes(r) ? r : 1;
}

export function saveRate(r: number) {
  write('rate', r);
}

/** 错题本条目：保存一次答错时的题目快照，便于在错题本里回看来源与解析 */
export interface WrongItem {
  id: string;
  question: string;
  options: string[];
  answer: number;
  picked: number;
  explain: string;
  lessonId: string;
  lessonNo: number;
  lessonTitle: string;
  addedAt: number;
}

export function loadWrong(): WrongItem[] {
  const arr = read<WrongItem[]>('wrongbook', []);
  if (!Array.isArray(arr)) return [];
  return arr.filter(
    (w) =>
      !!w &&
      typeof w.id === 'string' &&
      typeof w.question === 'string' &&
      Array.isArray(w.options) &&
      w.options.length >= 2 &&
      typeof w.answer === 'number' &&
      typeof w.picked === 'number' &&
      typeof w.lessonId === 'string' &&
      typeof w.lessonNo === 'number' &&
      typeof w.lessonTitle === 'string',
  );
}

export function saveWrong(list: WrongItem[]): WrongItem[] {
  write('wrongbook', list);
  return list;
}
