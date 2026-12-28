import { useCallback, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';

/** 双击（鼠标）/ 双击轻点（触屏）才激活朗读，避免滑动或单击时误触 */
const IGNORE = 'button, a, input, select, textarea, .term-link';

export function useDoubleRead(
  resolve: (target: EventTarget | null) => string | null,
  activate: (id: string) => void,
) {
  const activateRef = useRef(activate);
  activateRef.current = activate;
  const resolveRef = useRef(resolve);
  resolveRef.current = resolve;
  const lastTap = useRef<{ t: number; x: number; y: number; id: string } | null>(null);
  const down = useRef<{ x: number; y: number; id: string } | null>(null);
  const clearSelection = () => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      /* ignore */
    }
  };

  const onDoubleClick = useCallback((e: ReactMouseEvent<HTMLElement>) => {
    if ((e.target as Element | null)?.closest?.(IGNORE)) return;
    const id = resolveRef.current(e.target);
    if (!id) return;
    clearSelection();
    activateRef.current(id);
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return;
    if ((e.target as Element | null)?.closest?.(IGNORE)) {
      down.current = null;
      return;
    }
    const id = resolveRef.current(e.target);
    if (!id) {
      down.current = null;
      return;
    }
    down.current = { x: e.clientX, y: e.clientY, id };
  }, []);

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse') return;
    const d = down.current;
    down.current = null;
    if (!d) return;
    // 滑动超过 12px 视为滚动，不算一次轻点
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) {
      lastTap.current = null;
      return;
    }
    const now = Date.now();
    const prev = lastTap.current;
    if (prev && now - prev.t < 380 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 32 && prev.id === d.id) {
      lastTap.current = null;
      clearSelection();
      activateRef.current(d.id);
    } else {
      lastTap.current = { t: now, x: e.clientX, y: e.clientY, id: d.id };
    }
  }, []);

  const onPointerCancel = useCallback(() => {
    down.current = null;
  }, []);

  return { onDoubleClick, onPointerDown, onPointerUp, onPointerCancel };
}
