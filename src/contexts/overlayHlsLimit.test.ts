import { describe, it, expect } from 'vitest';
import { decideOverlayHls } from './overlayHlsLimit';

const v = (id: string) => ({ id, kind: 'video' as const });

describe('decideOverlayHls', () => {
  it('descriptor 未取得の層は pending・音声の層は対象外', () => {
    expect(decideOverlayHls([v('a'), { id: 'b', kind: 'audio' }], {}, false)).toEqual({
      a: 'pending'
    });
  });

  it('direct は上限に関係なく allow', () => {
    expect(decideOverlayHls([v('a'), v('b')], { a: 'direct', b: 'direct' }, true)).toEqual({
      a: 'allow',
      b: 'allow'
    });
  });

  it('メインの HLS も数え、先の層を優先して 3 本目を block する', () => {
    expect(decideOverlayHls([v('a'), v('b')], { a: 'hls', b: 'hls' }, true)).toEqual({
      a: 'allow',
      b: 'block'
    });
    expect(decideOverlayHls([v('a'), v('b')], { a: 'hls', b: 'hls' }, false)).toEqual({
      a: 'allow',
      b: 'allow'
    });
  });

  it('block された層は枠を使わない', () => {
    const r = decideOverlayHls([v('a'), v('b'), v('c')], { a: 'hls', b: 'hls', c: 'direct' }, true);
    expect(r).toEqual({ a: 'allow', b: 'block', c: 'allow' });
  });
});
