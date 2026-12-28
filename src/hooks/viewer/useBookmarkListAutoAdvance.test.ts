import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useBookmarkListAutoAdvance } from './useBookmarkListAutoAdvance';
import type { AdvanceRule } from '../../utils/bookmarkListPlayback';

function makeMedia() {
  const el = document.createElement('audio');
  let t = 0;
  Object.defineProperty(el, 'currentTime', { get: () => t, set: (v: number) => (t = v) });
  const at = (v: number, ev = 'timeupdate') => {
    t = v;
    el.dispatchEvent(new Event(ev));
  };
  return { el, at };
}

function setup(rule: AdvanceRule | null, over: { active?: boolean; loopActive?: boolean } = {}) {
  const m = makeMedia();
  const onAdvance = vi.fn();
  const props = { rule, active: true, loopActive: false, ...over };
  const hook = renderHook(
    (p) => useBookmarkListAutoAdvance({ mediaRef: { current: m.el }, onAdvance, ...p }),
    {
      initialProps: props
    }
  );
  return { ...m, onAdvance, ...hook };
}

describe('useBookmarkListAutoAdvance', () => {
  it('range-end: 終端を越えた瞬間に 1 回だけ送る', () => {
    const { at, onAdvance } = setup({ type: 'range-end', endSec: 10 });
    at(5);
    expect(onAdvance).not.toHaveBeenCalled();
    at(10.2);
    at(10.5);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('終端より後ろへシークしただけでは送らない', () => {
    const { at, onAdvance } = setup({ type: 'range-end', endSec: 10 });
    at(20, 'seeking');
    at(20, 'seeked');
    at(20.3);
    expect(onAdvance).not.toHaveBeenCalled();
  });

  it('media-seconds も越えた瞬間に送る', () => {
    const { at, onAdvance } = setup({ type: 'media-seconds', atSec: 7 });
    at(6.9);
    at(7.1);
    expect(onAdvance).toHaveBeenCalledTimes(1);
  });

  it('track-end / file-end は ended で送る', () => {
    for (const type of ['track-end', 'file-end'] as const) {
      const { el, onAdvance } = setup({ type });
      el.dispatchEvent(new Event('ended'));
      expect(onAdvance).toHaveBeenCalledTimes(1);
    }
  });

  it('manual / timer / null は何もしない', () => {
    for (const rule of [{ type: 'manual' }, { type: 'timer', ms: 1 }, null] as const) {
      const { el, at, onAdvance } = setup(rule);
      at(5);
      el.dispatchEvent(new Event('ended'));
      expect(onAdvance).not.toHaveBeenCalled();
    }
  });

  it('active が false / A-B ループ中は送らない', () => {
    const a = setup({ type: 'track-end' }, { active: false });
    a.el.dispatchEvent(new Event('ended'));
    expect(a.onAdvance).not.toHaveBeenCalled();
    const b = setup({ type: 'track-end' }, { loopActive: true });
    b.el.dispatchEvent(new Event('ended'));
    expect(b.onAdvance).not.toHaveBeenCalled();
  });

  it('rule が変わると再び送れる', () => {
    const { at, onAdvance, rerender } = setup({ type: 'range-end', endSec: 10 });
    at(9);
    at(10.1);
    rerender({ rule: { type: 'range-end', endSec: 30 }, active: true, loopActive: false });
    at(29);
    at(30.1);
    expect(onAdvance).toHaveBeenCalledTimes(2);
  });
});
