import { useEffect, useMemo, useRef, useState } from 'react';

/** 浏览器语音合成：优先中文普通话，没有语音引擎时按字数估算逐句高亮 */
export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener('voiceschanged', load);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load);
  }, []);
  return useMemo(
    () =>
      voices.find((v) => v.lang.startsWith('zh') && v.lang.includes('CN')) ??
      voices.find((v) => v.lang.startsWith('zh')),
    [voices],
  );
}

export interface ScriptLine {
  id: string;
  text: string;
}

const POS_PREFIX = 'hqd:speech:';

function readPos(key: string | undefined): number {
  if (!key) return 0;
  try {
    const v = Number(localStorage.getItem(POS_PREFIX + key) ?? '0');
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}

function writePos(key: string | undefined, i: number): void {
  if (!key) return;
  try {
    if (i > 0) localStorage.setItem(POS_PREFIX + key, String(i));
    else localStorage.removeItem(POS_PREFIX + key);
  } catch {
    /* localStorage 不可用时忽略 */
  }
}

/**
 * 朗读控制器。
 * - session：一次朗读会话是否开启（播放中或暂停中都算，用于显示浮动控制条）
 * - start(i)：从第 i 句开始朗读；toggle()：播放/暂停；stop()：结束并清空进度
 * - storageKey：按「课 + 难度 + 是否完整版」记住上次听到第几句，下次打开可续读
 */
export function useSpeech(lines: ScriptLine[], rate: number, storageKey?: string) {
  const [playing, setPlaying] = useState(false);
  const [session, setSession] = useState(false);
  const [idx, setIdx] = useState(() => readPos(storageKey));
  const zhVoice = useVoices();
  const cancelled = useRef(true);
  /** 每次开始/打断/结束时自增：旧语音的 onend/onerror 回调据此作废，避免打断后旧句子把进度抢回去 */
  const gen = useRef(0);
  /** 当前正在朗读的 utterance：旧语音的 onend/onerror 以对象身份作废 */
  const currentUtt = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<number | null>(null);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const voiceRef = useRef(zhVoice);
  voiceRef.current = zhVoice;
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const keyRef = useRef(storageKey);
  keyRef.current = storageKey;

  const clearTimer = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const cancelSynth = () => {
    currentUtt.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };

  const speakFrom = (i: number) => {
    const list = linesRef.current;
    if (i >= list.length) {
      // 读到结尾：结束会话并清空进度
      cancelled.current = true;
      setPlaying(false);
      setSession(false);
      setIdx(0);
      writePos(keyRef.current, 0);
      return;
    }
    cancelled.current = false;
    const myGen = ++gen.current;
    setIdx(i);
    writePos(keyRef.current, i);
    const line = list[i];
    const voice = voiceRef.current;
    const fallbackNext = () => {
      // 浏览器语音引擎不可用 / 立即报错时，至少让高亮按字数节奏走下去
      const dur = Math.max(1800, (line.text.length * 165) / rateRef.current);
      timer.current = window.setTimeout(() => {
        if (!cancelled.current && myGen === gen.current && idxRef.current === i) speakFrom(i + 1);
      }, dur);
    };
    if (voice && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(line.text);
      currentUtt.current = u;
      u.voice = voice;
      u.rate = rateRef.current;
      u.lang = voice.lang;
      const startedAt = Date.now();
      let fellBack = false;
      const step = () => {
        // 已经被 later 的点击/暂停/换课打断：旧语音的回调一律忽略
        if (cancelled.current || myGen !== gen.current || currentUtt.current !== u || idxRef.current !== i) return;
        if (fellBack) return;
        // 有的安卓浏览器 / 无声环境会在几十毫秒内触发 onend，明显没有真正朗读
        if (Date.now() - startedAt < 300) {
          fellBack = true;
          fallbackNext();
        } else {
          speakFrom(i + 1);
        }
      };
      u.onend = step;
      u.onerror = step;
      window.speechSynthesis.speak(u);
    } else {
      fallbackNext();
    }
  };

  const start = (from?: number) => {
    const list = linesRef.current;
    if (!list.length) return;
    const at = Math.max(0, Math.min(list.length - 1, from ?? Math.min(idxRef.current, list.length - 1)));
    clearTimer();
    gen.current += 1; // 作废旧语音可能迟到的 onend/onerror
    cancelSynth();
    cancelled.current = false;
    setSession(true);
    setPlaying(true);
    // 有的浏览器（iOS/安卓 WebView）cancel 之后立刻 speak 会被吞掉，给 cancel 一点时间收尾
    window.setTimeout(() => {
      if (!cancelled.current) speakFrom(at);
    }, 90);
  };

  const pause = () => {
    if (!playingRef.current) return;
    cancelled.current = true;
    gen.current += 1;
    clearTimer();
    cancelSynth();
    setPlaying(false);
    writePos(keyRef.current, idxRef.current);
  };

  const toggle = () => {
    if (playingRef.current) pause();
    else start();
  };

  const playFrom = (i: number) => start(i);

  const stepTo = (i: number) => {
    const list = linesRef.current;
    if (!list.length) return;
    const at = Math.max(0, Math.min(list.length - 1, i));
    writePos(keyRef.current, at);
    setIdx(at);
    setSession(true);
    if (playingRef.current) start(at);
  };

  const next = () => stepTo(idxRef.current + 1);
  const prev = () => stepTo(idxRef.current - 1);

  const stop = () => {
    cancelled.current = true;
    gen.current += 1;
    clearTimer();
    cancelSynth();
    setPlaying(false);
    setSession(false);
    setIdx(0);
    writePos(keyRef.current, 0);
  };

  /** 变速：若正在播放，则从当前句以新语速重播；暂停中则只更新语速 */
  const restartCurrent = () => {
    if (!playingRef.current) return;
    const at = idxRef.current;
    clearTimer();
    gen.current += 1;
    cancelSynth();
    cancelled.current = false;
    window.setTimeout(() => {
      if (!cancelled.current) speakFrom(at);
    }, 90);
  };

  // 换课 / 换难度 / 展开完整版：停止当前朗读，读取新位置（不删除已保存进度）
  useEffect(() => {
    cancelled.current = true;
    gen.current += 1;
    clearTimer();
    cancelSynth();
    setPlaying(false);
    setSession(false);
    const p = readPos(storageKey);
    const max = Math.max(0, linesRef.current.length - 1);
    setIdx(Math.min(p, max));
  }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // 行数变少（例如从完整版切回短版）时，把越界的进度拉回来
  useEffect(() => {
    if (idxRef.current > Math.max(0, lines.length - 1)) {
      setIdx(Math.max(0, lines.length - 1));
    }
  }, [lines.length]);

  // 卸载时只停声，不删除进度
  useEffect(
    () => () => {
      cancelled.current = true;
      gen.current += 1;
      if (timer.current) window.clearTimeout(timer.current);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },
    [],
  );

  return {
    playing,
    session,
    idx,
    total: lines.length,
    voiceAvailable: Boolean(zhVoice),
    toggle,
    stop,
    start,
    playFrom,
    pause,
    resume: start,
    next,
    prev,
    restartCurrent,
  };
}

export type SpeechController = ReturnType<typeof useSpeech>;
