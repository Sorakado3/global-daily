export type Level = 'intro' | 'advanced';

const PFX = 'hqd:v2:';
const COOKIE_PFX = 'hqd_v2_';
const MIRROR_KEYS = new Set(['learned', 'favs', 'level', 'rate']);

/**
 * 本地存储的可写检测：部分浏览器（无痕模式、禁用 Cookie/网站数据）会让
 * localStorage 抛异常或写入即丢。检测失败时由界面提示用户并可备份进度。
 */
let lsOk = false;
try {
  const probe = PFX + '__probe';
  localStorage.setItem(probe, '1');
  lsOk = localStorage.getItem(probe) === '1';
  localStorage.removeItem(probe);
} catch {
  lsOk = false;
}

export function storageWorks(): boolean {
  return lsOk;
}

function readCookie(key: string): string | null {
  try {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + COOKIE_PFX + key + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

function writeCookie(key: string, value: string) {
  try {
    const enc = encodeURIComponent(value);
    if (enc.length > 3800) return; // 超出单条 Cookie 上限时交给 IndexedDB
    document.cookie = `${COOKIE_PFX}${key}=${enc}; Max-Age=63072000; Path=/; SameSite=Lax`;
  } catch {
    /* 忽略 */
  }
}

/* ── IndexedDB 备份：localStorage 被清理时还能从 IDB 找回进度 ── */
const DB_NAME = 'hqd-progress';
const DB_STORE = 'kv';

function idbOpen(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(key: string, value: string) {
  void idbOpen().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(value, key);
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    } catch {
      db.close();
    }
  });
}

function idbGet(key: string): Promise<string | null> {
  return idbOpen().then(
    (db) =>
      new Promise<string | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(DB_STORE, 'readonly');
          const req = tx.objectStore(DB_STORE).get(key);
          req.onsuccess = () => {
            db.close();
            resolve(typeof req.result === 'string' ? req.result : null);
          };
          req.onerror = () => {
            db.close();
            resolve(null);
          };
        } catch {
          db.close();
          resolve(null);
        }
      }),
  );
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PFX + key);
    if (raw !== null) return JSON.parse(raw) as T;
  } catch {
    /* localStorage 不可用则继续走 Cookie 备份 */
  }
  if (MIRROR_KEYS.has(key)) {
    const c = readCookie(key);
    if (c !== null) {
      try {
        const v = JSON.parse(c) as T;
        try {
          localStorage.setItem(PFX + key, c);
        } catch {
          /* 仅用内存值 */
        }
        return v;
      } catch {
        /* 损坏的 Cookie 忽略 */
      }
    }
  }
  return fallback;
}

function write(key: string, value: unknown) {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return;
  }
  try {
    localStorage.setItem(PFX + key, raw);
  } catch {
    /* 隐私模式或存储已满时静默降级 */
  }
  if (MIRROR_KEYS.has(key)) writeCookie(key, raw);
  idbPut(key, raw);
}

export function loadSet(key: 'learned' | 'favs'): Set<string> {
  const arr = read<string[]>(key, []);
  return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
}

export function saveSet(key: 'learned' | 'favs', set: Set<string>) {
  write(key, [...set]);
}

/**
 * 异步读取 IndexedDB 里的学习/收藏备份（localStorage 被浏览器清掉时用于恢复）。
 * 返回 null 表示没有可用备份。
 */
export async function loadSetBackups(): Promise<{ learned?: string[]; favs?: string[] } | null> {
  const out: { learned?: string[]; favs?: string[] } = {};
  try {
    for (const key of ['learned', 'favs'] as const) {
      const raw = await idbGet(key);
      if (!raw) continue;
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) out[key] = arr.filter((x): x is string => typeof x === 'string');
      } catch {
        /* 忽略损坏的备份 */
      }
    }
  } catch {
    /* 忽略 */
  }
  return out.learned || out.favs ? out : null;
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
