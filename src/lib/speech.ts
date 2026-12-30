import { useEffect, useMemo, useRef, useState } from 'react';

export type VoicePresetId = 'gentle' | 'clear' | 'calm' | 'lullaby';

export interface VoicePresetDef {
  id: VoicePresetId;
  /** 完整名称（弹层/aria 用） */
  label: string;
  /** 短标签（朗读条小按钮） */
  short: string;
  gender: 'female' | 'male';
  /** 音调（Web Speech pitch，1 为默认） */
  pitch: number;
  /** 语速系数（叠加在用户选的 0.8/1/1.25 上） */
  rateFactor: number;
  /** 名字命中这些词的语音优先（音色更贴近该档位） */
  prefer: RegExp;
}

/** 四档声线：两档女声、两档男声，最后一档压低音调与语速，适合睡前听 */
export const VOICE_PRESETS: VoicePresetDef[] = [
  {
    id: 'gentle',
    label: '温柔女声',
    short: '温柔',
    gender: 'female',
    pitch: 1.0,
    rateFactor: 1.0,
    prefer: /xiaoxiao|晓晓|xiaoyi|晓伊|xiaohan|晓涵|xiaomeng|晓梦|huihui|慧慧|yaoyao|瑶瑶|xiaoxuan|晓萱|xiaomo|晓墨|meijia|美嘉/i,
  },
  {
    id: 'clear',
    label: '清亮女声',
    short: '清亮',
    gender: 'female',
    pitch: 1.1,
    rateFactor: 1.03,
    prefer: /xiaoyi|晓伊|xiaoxiao|晓晓|xiaoshuang|晓双|xiaorui|晓睿|xiaoyan|晓颜|xiaoyou|晓悠|xiaozhen|晓甄|huihui|慧慧|yaoyao|瑶瑶|xiaohan|晓涵/i,
  },
  {
    id: 'calm',
    label: '沉稳男声',
    short: '沉稳',
    gender: 'male',
    pitch: 0.92,
    rateFactor: 0.96,
    prefer: /yunjian|云健|yunxi|云希|kangkang|康康|wanlung|云龙|zhiwei|志伟|danny|丹尼|eddy|埃迪/i,
  },
  {
    id: 'lullaby',
    label: '低沉催眠',
    short: '催眠',
    gender: 'male',
    pitch: 0.8,
    rateFactor: 0.82,
    prefer: /yunyang|云扬|yunze|云哲|yunfeng|云枫|yunye|云野|yunhao|云皓|yunxi|云希|yunlong|云龙|kangkang|康康/i,
  },
];

const VOICE_PREF_KEY = 'hqd:voice';
const ENGINE_KEY = 'hqd:voiceEngine';
const ONLINE_URL_KEY = 'hqd:ttsUrl';
/** 默认在线语音 Worker（用户部署的 wangwangit/tts） */
const ONLINE_DEFAULT = 'https://world-tts.yubanhonglin.workers.dev';
export type VoiceEngine = 'system' | 'online';
/** 在线神经语音（Edge TTS / Cloudflare Worker）声线映射 */
export const ONLINE_VOICE: Record<VoicePresetId, string> = {
  gentle: 'zh-CN-XiaoxiaoNeural',
  clear: 'zh-CN-XiaoyiNeural',
  calm: 'zh-CN-YunjianNeural',
  lullaby: 'zh-CN-YunxiNeural',
};
function readEngine(): VoiceEngine {
  try {
    return localStorage.getItem(ENGINE_KEY) === 'online' ? 'online' : 'system';
  } catch {
    return 'system';
  }
}
function readOnlineUrl(): string {
  try {
    return (localStorage.getItem(ONLINE_URL_KEY) || ONLINE_DEFAULT).trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function readVoicePreset(): VoicePresetId {
  try {
    const v = localStorage.getItem(VOICE_PREF_KEY);
    if (v && VOICE_PRESETS.some((p) => p.id === v)) return v as VoicePresetId;
  } catch {
    /* localStorage 不可用时用默认 */
  }
  return 'gentle';
}

function saveVoicePreset(id: VoicePresetId): void {
  try {
    localStorage.setItem(VOICE_PREF_KEY, id);
  } catch {
    /* ignore */
  }
}

function isZh(v: SpeechSynthesisVoice): boolean {
  return /^zh/i.test(v.lang) || /chinese|中文|普通话|國語|粵語/i.test(v.name);
}

type VoiceGender = 'male' | 'female' | 'unknown';

const MALE_NAME =
  /yunxi|云希|yunjian|云健|yunyang|云扬|yunze|云哲|yunfeng|云枫|yunye|云野|yunhao|云皓|yunlong|云龙|kangkang|康康|wanlung|云龙|zhiwei|志伟|danny|丹尼|eddy|埃迪/i;
const FEMALE_NAME =
  /xiaoxiao|晓晓|xiaoyi|晓伊|xiaohan|晓涵|xiaomeng|晓梦|xiaomo|晓墨|xiaorui|晓睿|xiaoshuang|晓双|xiaoxuan|晓萱|xiaoyan|晓颜|xiaoyou|晓悠|xiaozhen|晓甄|huihui|慧慧|yaoyao|瑶瑶|meijia|美嘉|tracy|善怡|sinji|hiu|fun|yuk|曉|晓|女|female/i;

function classifyVoice(v: SpeechSynthesisVoice): VoiceGender {
  if (MALE_NAME.test(v.name) || /男|male/i.test(v.name)) return 'male';
  if (FEMALE_NAME.test(v.name)) return 'female';
  return 'unknown';
}

function pickVoice(
  voices: SpeechSynthesisVoice[],
  preset: VoicePresetDef,
): { voice: SpeechSynthesisVoice | null; simulated: boolean } {
  const zh = voices.filter(isZh);
  if (!zh.length) return { voice: null, simulated: false };
  const matches = zh.filter((v) => classifyVoice(v) === preset.gender);
  const pool = matches.length ? matches : zh;
  const voice = pool.find((v) => preset.prefer.test(v.name)) ?? pool[0];
  // 当前档位需要的性别在本机没有可用语音时，用现有语音 + 音调/语速变调近似
  return { voice, simulated: matches.length === 0 };
}

/** 浏览器语音合成：取系统里的全部中文语音 */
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
      voices
        .filter(isZh)
        .sort((a, b) => {
          const aCN = /^zh[-_]CN/i.test(a.lang) ? 0 : 1;
          const bCN = /^zh[-_]CN/i.test(b.lang) ? 0 : 1;
          return aCN - bCN || a.name.localeCompare(b.name);
        }),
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
 * - 声线：按系统可用语音自动匹配；选男声而本机没有男声语音时用变调近似，并给出提示
 */
export function useSpeech(lines: ScriptLine[], rate: number, storageKey?: string) {
  const [playing, setPlaying] = useState(false);
  const [session, setSession] = useState(false);
  const [idx, setIdx] = useState(() => readPos(storageKey));
  const [voiceId, setVoiceId] = useState<VoicePresetId>(() => readVoicePreset());
  const zhVoices = useVoices();
  const [engine, setEngine] = useState<VoiceEngine>(() => readEngine());
  const [onlineUrl, setOnlineUrl] = useState(() => readOnlineUrl());
  const [onlineFail, setOnlineFail] = useState('');
  const onlineFailRef = useRef('');
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const onlineUrlRef = useRef(onlineUrl);
  onlineUrlRef.current = onlineUrl;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  /** 在线语音预取缓存：按「声线|语速|段号」缓存 Blob，播放当前段时提前合成后面几段 */
  const ttsCache = useRef<Map<string, Blob>>(new Map());
  const ttsInflight = useRef<Map<string, Promise<Blob>>>(new Map());
  /** 在线接口一次失败后本会话不再重试（避免每段都等超时），切换声线/重新开始时恢复 */
  const onlineDown = useRef(false);
  const preset = VOICE_PRESETS.find((p) => p.id === voiceId) ?? VOICE_PRESETS[0];
  const picked = useMemo(() => pickVoice(zhVoices, preset), [zhVoices, preset]);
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
  const voiceRef = useRef(picked.voice);
  voiceRef.current = picked.voice;
  const pitchRef = useRef(preset.pitch);
  pitchRef.current = preset.pitch;
  /** 本机缺少目标性别语音时，用更强的音调偏移做近似：男声用女声降调，女声用男声升调 */
  const simScaleRef = useRef(1);
  simScaleRef.current = picked.simulated ? (preset.gender === 'male' ? 0.62 : 1.28) : 1;
  const factorRef = useRef(preset.rateFactor);
  factorRef.current = preset.rateFactor;
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const keyRef = useRef(storageKey);
  keyRef.current = storageKey;
  const voiceIdRef = useRef(voiceId);
  voiceIdRef.current = voiceId;

  const clearTimer = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const stopAudio = () => {
    const a = audioRef.current;
    audioRef.current = null;
    if (a) {
      try {
        a.onended = null;
        a.onerror = null;
        a.pause();
        a.removeAttribute('src');
      } catch {
        /* ignore */
      }
    }
    if (audioUrlRef.current) {
      try {
        URL.revokeObjectURL(audioUrlRef.current);
      } catch {
        /* ignore */
      }
      audioUrlRef.current = null;
    }
  };

  const cancelSynth = () => {
    stopAudio();
    currentUtt.current = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  };

  const fetchTts = (i: number): Promise<Blob> => {
    const key = `${voiceIdRef.current}|${rateRef.current}|${i}`;
    const hit = ttsCache.current.get(key);
    if (hit) return Promise.resolve(hit);
    const running = ttsInflight.current.get(key);
    if (running) return running;
    const line = linesRef.current[i];
    const url = `${onlineUrlRef.current}/v1/audio/speech`;
    const vp = VOICE_PRESETS.find((p) => p.id === voiceIdRef.current) ?? VOICE_PRESETS[0];
    const body = JSON.stringify({
      input: line.text,
      voice: ONLINE_VOICE[voiceIdRef.current],
      speed: Math.max(0.5, Math.min(2, rateRef.current * vp.rateFactor)),
      pitch: '0%',
      style: 'general',
    });
    const ctl = new AbortController();
    const t = window.setTimeout(() => ctl.abort(), 8000);
    const p = fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ctl.signal })
      .then((r) => {
        window.clearTimeout(t);
        if (!r.ok) throw new Error(`tts ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        if (ttsCache.current.size > 36) {
          const firstKey = ttsCache.current.keys().next().value;
          if (firstKey !== undefined) ttsCache.current.delete(firstKey);
        }
        ttsCache.current.set(key, blob);
        ttsInflight.current.delete(key);
        return blob;
      })
      .catch((e) => {
        window.clearTimeout(t);
        ttsInflight.current.delete(key);
        throw e;
      });
    ttsInflight.current.set(key, p);
    return p;
  };

  /** 预取从 i 开始的后 3 段，让在线语音一段接一段不中断 */
  const prefetch = (i: number) => {
    if (engineRef.current !== 'online' || onlineDown.current || !onlineUrlRef.current) return;
    const n = linesRef.current.length;
    for (let k = i; k < Math.min(n, i + 3); k += 1) {
      void fetchTts(k).catch(() => {
        /* 真正的失败在播放当前段时统一处理并回退系统语音 */
      });
    }
  };

  const markOnlineFail = () => {
    onlineDown.current = true;
    if (onlineFailRef.current) return;
    let host = onlineUrlRef.current;
    try {
      host = new URL(onlineUrlRef.current).host || host;
    } catch {
      /* keep raw */
    }
    const msg = `在线语音连不上 ${host}，已改用本机语音；点「在线」可换地址或关闭`;
    onlineFailRef.current = msg;
    setOnlineFail(msg);
  };

  const speakFrom = (i: number, forceSystem = false) => {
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
    const effectiveRate = rateRef.current * factorRef.current;
    // 在线神经语音：优先用预取缓存，无缓存则请求 Worker 合成，用 <audio> 播放；失败自动退回系统语音
    if (!forceSystem && engineRef.current === 'online' && onlineUrlRef.current && !onlineDown.current) {
      // 注意：不要用 idxRef 校验（state/render 有延迟；缓存命中时 promise 微任务先于渲染完成）
      const alive = () => !cancelled.current && myGen === gen.current;
      fetchTts(i)
        .then((blob) => {
          if (!alive()) return;
          const objUrl = URL.createObjectURL(blob);
          audioUrlRef.current = objUrl;
          const a = new Audio(objUrl);
          audioRef.current = a;
          a.onended = () => {
            if (!alive()) return;
            audioRef.current = null;
            speakFrom(i + 1);
          };
          a.onerror = () => {
            if (!alive()) return;
            markOnlineFail();
            speakFrom(i, true);
          };
          // 播放当前段的同时继续预取后面几段（第一段已在 start 时预取）
          prefetch(i + 1);
          void a.play().catch(() => {
            if (!alive()) return;
            markOnlineFail();
            speakFrom(i, true);
          });
        })
        .catch(() => {
          markOnlineFail();
          if (alive()) speakFrom(i, true);
        });
      return;
    }
    const fallbackNext = () => {
      // 浏览器语音引擎不可用 / 立即报错时，至少让高亮按字数节奏走下去
      const dur = Math.max(1800, (line.text.length * 165) / effectiveRate);
      timer.current = window.setTimeout(() => {
        if (!cancelled.current && myGen === gen.current && idxRef.current === i) speakFrom(i + 1);
      }, dur);
    };
    if (voice && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(line.text);
      currentUtt.current = u;
      u.voice = voice;
      u.rate = Math.max(0.5, Math.min(2, effectiveRate));
      u.pitch = Math.max(0.1, Math.min(2, pitchRef.current * simScaleRef.current));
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
    onlineDown.current = false;
    if (onlineFailRef.current) { onlineFailRef.current = ''; setOnlineFail(''); }
    setSession(true);
    setPlaying(true);
    prefetch(at);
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
    onlineDown.current = false;
    if (onlineFailRef.current) { onlineFailRef.current = ''; setOnlineFail(''); }
    prefetch(at);
    window.setTimeout(() => {
      if (!cancelled.current) speakFrom(at);
    }, 90);
  };

  /** 切换声线：立即记住偏好；若正在朗读，从当前句用新声线重播 */
  const changeVoice = (id: VoicePresetId) => {
    if (id === voiceIdRef.current) return;
    voiceIdRef.current = id;
    setVoiceId(id);
    saveVoicePreset(id);
    onlineDown.current = false;
    if (onlineFailRef.current) { onlineFailRef.current = ''; setOnlineFail(''); }
    if (playingRef.current) restartCurrent();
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

  // 打开课程/晚报、切换难度或完整版时，提前预热当前段与后面两段的在线语音，减少首次点击的等待
  useEffect(() => {
    const n = linesRef.current.length;
    if (n) prefetch(Math.min(idxRef.current, n - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.length, storageKey]);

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

  const toggleOnline = () => {
    const closeOnline = () => {
      engineRef.current = 'system';
      setEngine('system');
      onlineDown.current = false;
      if (onlineFailRef.current) {
        onlineFailRef.current = '';
        setOnlineFail('');
      }
      try {
        localStorage.setItem(ENGINE_KEY, 'system');
      } catch {
        /* ignore */
      }
      if (playingRef.current) restartCurrent();
    };
    const enableOnline = (url: string, saveUrl: boolean) => {
      if (saveUrl) {
        try {
          localStorage.setItem(ONLINE_URL_KEY, url);
        } catch {
          /* ignore */
        }
        onlineUrlRef.current = url;
        setOnlineUrl(url);
      }
      engineRef.current = 'online';
      setEngine('online');
      onlineDown.current = false;
      if (onlineFailRef.current) {
        onlineFailRef.current = '';
        setOnlineFail('');
      }
      try {
        localStorage.setItem(ENGINE_KEY, 'online');
      } catch {
        /* ignore */
      }
      if (playingRef.current) restartCurrent();
    };
    const askUrl = (message: string, initial: string): string | null => {
      const input = window.prompt(message, initial);
      if (input === null) return null;
      const next = input.trim().replace(/\/+$/, '');
      if (!next) return '';
      return /^https?:\/\//i.test(next) ? next : `https://${next}`;
    };
    if (engineRef.current === 'online') {
      // 已经能正常连接：再点一次 = 关闭在线语音
      if (!onlineFailRef.current) {
        closeOnline();
        return;
      }
      // 在线失败后再点：让用户换地址（留空 = 关闭）
      const next = askUrl('在线语音连不上。请输入你的 TTS 地址（例如 https://tts.你的域名；留空则关闭在线语音）：', onlineUrlRef.current);
      if (next === null) return;
      if (!next) {
        closeOnline();
        return;
      }
      enableOnline(next, true);
      return;
    }
    // 从系统语音切到在线：没有地址就先问
    let url = onlineUrlRef.current;
    if (!url) {
      const next = askUrl('请输入你的 TTS 地址（例如 https://tts.你的域名）：', ONLINE_DEFAULT);
      if (!next) return;
      url = next;
      enableOnline(url, true);
      return;
    }
    enableOnline(url, false);
  };

  const voiceNote = engine === 'online'
    ? (onlineFail || (onlineUrl ? `在线神经语音：${ONLINE_VOICE[preset.id]}` : '未配置在线语音地址'))
    : !picked.voice
    ? '本机没有可用中文语音，将按计时逐段高亮'
    : picked.simulated
      ? `本机未找到${preset.gender === 'male' ? '男声' : '女声'}语音，已用${preset.gender === 'male' ? '降调' : '升调'}模拟（音调约 ${Math.round(preset.pitch * (preset.gender === 'male' ? 0.62 : 1.28) * 100)}%）`
      : undefined;

  return {
    playing,
    session,
    idx,
    total: lines.length,
    voiceAvailable: Boolean(picked.voice),
    voiceId,
    changeVoice,
    voiceNote,
    onlineEnabled: engine === 'online',
    toggleOnline,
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
