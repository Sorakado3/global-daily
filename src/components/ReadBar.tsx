import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Pause, Play, X } from 'lucide-react';
import { useState } from 'react';
import { VOICE_PRESETS, type VoicePresetId } from '../lib/speech';

interface Props {
  playing: boolean;
  idx: number;
  total: number;
  /** 当前正在读的句子/段落的文字（展开时显示） */
  lineText: string;
  unit?: string;
  /** 「sheet」时贴在课程抽屉底部操作栏上方；默认悬浮在底部导航之上 */
  place?: 'page' | 'sheet';
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onStop: () => void;
  rates?: { value: number; onChange: (r: number) => void };
  voice?: { value: VoicePresetId; onChange: (id: VoicePresetId) => void; note?: string; online?: { enabled: boolean; onClick: () => void } };
}

export default function ReadBar({
  playing,
  idx,
  total,
  lineText,
  unit = '句',
  place = 'page',
  onToggle,
  onPrev,
  onNext,
  onStop,
  rates,
  voice,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const n = Math.max(1, total);
  const shown = Math.min(idx + 1, n);
  return (
    <div className={`read-bar read-bar-${place}${playing ? ' is-playing' : ''}`} role="region" aria-label="朗读控制">
      <div className="rb-row">
        <button
          type="button"
          className="rb-toggle"
          aria-label={playing ? '暂停朗读' : '继续朗读'}
          onClick={onToggle}
        >
          {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
        </button>
        <div className="rb-main">
          <div className="rb-line">
            <span className="rb-state">{playing ? '朗读中' : '已暂停'}</span>
            <span className="rb-count">
              第 {shown} / {n} {unit}
            </span>
            {playing && (
              <span className="rb-wave" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        </div>
        <div className="rb-btns">
          <button type="button" className="rb-btn" aria-label="上一句" onClick={onPrev} disabled={shown <= 1}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="rb-btn" aria-label="下一句" onClick={onNext} disabled={shown >= n}>
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="rb-btn"
            aria-label={expanded ? '收起当前句' : '展开当前句'}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          <button type="button" className="rb-btn rb-close" aria-label="关闭朗读" onClick={onStop}>
            <X size={16} />
          </button>
        </div>
      </div>
      {expanded && <p className="rb-text">{lineText}</p>}
      {(voice || rates) && (
        <div className="rb-foot">
          {voice && (
            <div className="rb-voices" role="group" aria-label="声线">
              {VOICE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`rb-voice${voice.value === p.id ? ' is-active' : ''}`}
                  aria-pressed={voice.value === p.id}
                  title={p.label}
                  onClick={() => voice.onChange(p.id)}
                >
                  {p.short}
                </button>
              ))}
              {voice.online && (
                <button
                  type="button"
                  className={`rb-voice rb-online${voice.online.enabled ? ' is-active' : ''}`}
                  aria-pressed={voice.online.enabled}
                  title="在线语音：已连接时点此关闭；连接失败时点此换地址或关闭"
                  onClick={voice.online.onClick}
                >
                  在线
                </button>
              )}
            </div>
          )}
          {rates && (
            <div className="rb-rates" role="group" aria-label="语速">
              {[0.8, 1, 1.25].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`rb-rate${rates.value === r ? ' is-active' : ''}`}
                  onClick={() => rates.onChange(r)}
                >
                  {r}×
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {voice?.note && <p className="rb-voice-note">{voice.note}</p>}
    </div>
  );
}
