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

export function useSpeech(lines: ScriptLine[], rate: number) {
  const [playing, setPlaying] = useState(false);
  const [idx, setIdx] = useState(0);
  const zhVoice = useVoices();
  const cancelled = useRef(true);
  const timer = useRef<number | null>(null);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const voiceRef = useRef(zhVoice);
  voiceRef.current = zhVoice;

  const clearTimer = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const stop = () => {
    cancelled.current = true;
    clearTimer();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setPlaying(false);
    setIdx(0);
  };

  const speakFrom = (i: number) => {
    const list = linesRef.current;
    if (i >= list.length) {
      setPlaying(false);
      setIdx(0);
      return;
    }
    setIdx(i);
    const line = list[i];
    const voice = voiceRef.current;
    if (voice && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(line.text);
      u.voice = voice;
      u.rate = rateRef.current;
      u.lang = voice.lang;
      u.onend = () => {
        if (!cancelled.current) speakFrom(i + 1);
      };
      u.onerror = () => {
        if (!cancelled.current) speakFrom(i + 1);
      };
      window.speechSynthesis.speak(u);
    } else {
      // 无语音引擎时的降级：按字数估算停留时长
      const dur = Math.max(1800, (line.text.length * 165) / rateRef.current);
      timer.current = window.setTimeout(() => {
        if (!cancelled.current) speakFrom(i + 1);
      }, dur);
    }
  };

  const start = (from = 0) => {
    if (!linesRef.current.length) return;
    cancelled.current = false;
    setPlaying(true);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    speakFrom(from);
  };

  const toggle = () => {
    if (playing) stop();
    else start(0);
  };

  /** 变速：若正在播放，则从当前句以新语速重播 */
  const restartCurrent = () => {
    if (!playing) return;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    clearTimer();
    cancelled.current = false;
    const at = idx;
    window.setTimeout(() => speakFrom(at), 60);
  };

  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    playing,
    idx,
    voiceAvailable: Boolean(zhVoice),
    toggle,
    stop,
    start,
    restartCurrent,
  };
}
