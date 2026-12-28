import { describe, it, expect, afterEach, vi } from 'vitest';
import { detectClientCodecs } from './videoClientCodecs';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('detectClientCodecs', () => {
  it('MediaSource 不在なら全 false', () => {
    expect(detectClientCodecs()).toEqual({ hevc: false, av1: false });
  });

  it('isTypeSupported が hvc1 を true → hevc のみ true', () => {
    vi.stubGlobal('MediaSource', { isTypeSupported: (t: string) => t.includes('hvc1') });
    expect(detectClientCodecs()).toEqual({ hevc: true, av1: false });
  });

  it('isTypeSupported が全許可 → 両方 true', () => {
    vi.stubGlobal('MediaSource', { isTypeSupported: () => true });
    expect(detectClientCodecs()).toEqual({ hevc: true, av1: true });
  });
});
