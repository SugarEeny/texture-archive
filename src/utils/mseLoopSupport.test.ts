import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decideLoopStrategy,
  getMseConstructor,
  isAirPlayActive,
  isDocumentVisible,
  type LoopStrategyInput
} from './mseLoopSupport';

const ok: LoopStrategyInput = {
  mode: 'direct',
  durationSec: 10,
  hasMse: true,
  typeSupported: true,
  airPlay: false,
  abandoned: false,
  visible: true
};

describe('decideLoopStrategy', () => {
  it('すべて満たすと mse', () => {
    expect(decideLoopStrategy(ok)).toEqual({ strategy: 'mse', reason: 'ok' });
  });

  it.each([
    ['hls は seek', { mode: 'hls' as const }, 'not-direct'],
    ['0.5 秒未満は seek', { durationSec: 0.49 }, 'duration-out-of-range'],
    ['60 秒超は seek', { durationSec: 60.01 }, 'duration-out-of-range'],
    ['MSE の実装が無ければ seek', { hasMse: false }, 'no-mse'],
    ['mime が未対応なら seek', { typeSupported: false }, 'type-unsupported'],
    ['AirPlay 中は seek', { airPlay: true }, 'airplay'],
    ['諦め記録にある区間は seek', { abandoned: true }, 'abandoned'],
    ['背面なら seek', { visible: false }, 'hidden']
  ])('%s', (_name, override, reason) => {
    expect(decideLoopStrategy({ ...ok, ...override })).toEqual({ strategy: 'seek', reason });
  });

  it('区間の長さは 0.5 秒ちょうど・60 秒ちょうども mse', () => {
    expect(decideLoopStrategy({ ...ok, durationSec: 0.5 }).strategy).toBe('mse');
    expect(decideLoopStrategy({ ...ok, durationSec: 60 }).strategy).toBe('mse');
  });
});

describe('環境の読み取り', () => {
  afterEach(() => vi.restoreAllMocks());

  it('getMseConstructor は ManagedMediaSource を優先し、無ければ MediaSource', () => {
    class A {}
    class B {}
    expect(getMseConstructor({ ManagedMediaSource: A, MediaSource: B })).toBe(A);
    expect(getMseConstructor({ MediaSource: B })).toBe(B);
    expect(getMseConstructor({})).toBeUndefined();
  });

  it('isAirPlayActive は remote.state=connected か webkitCurrentPlaybackTargetIsWireless', () => {
    expect(isAirPlayActive({})).toBe(false);
    expect(isAirPlayActive({ remote: { state: 'disconnected' } })).toBe(false);
    expect(isAirPlayActive({ remote: { state: 'connected' } })).toBe(true);
    expect(isAirPlayActive({ webkitCurrentPlaybackTargetIsWireless: true })).toBe(true);
  });

  it('isDocumentVisible は visibilityState が visible のときだけ true', () => {
    expect(isDocumentVisible({ visibilityState: 'visible' })).toBe(true);
    expect(isDocumentVisible({ visibilityState: 'hidden' })).toBe(false);
  });
});
