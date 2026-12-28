// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { encodePeaks, decodePeaks } from './peaksFormat';
import { PEAKS_HEADER_BYTES } from '../../../../src/types/waveform';

describe('peaksFormat', () => {
  it('encode → decode で値が往復する', () => {
    const data = Int8Array.from([-128, 127, -1, 1, 0, 0]);
    const buf = encodePeaks({ bucketMicros: 10_000, durationMs: 30, data });
    expect(buf.length).toBe(PEAKS_HEADER_BYTES + 6);
    expect(buf.toString('ascii', 0, 4)).toBe('TAPK');
    const d = decodePeaks(buf);
    expect(d.bucketMicros).toBe(10_000);
    expect(d.durationMs).toBe(30);
    expect(d.count).toBe(3);
    expect(Array.from(d.data)).toEqual(Array.from(data));
  });

  it('magic 違いはエラー', () => {
    const buf = encodePeaks({ bucketMicros: 1, durationMs: 1, data: new Int8Array(2) });
    buf.write('XXXX', 0, 'ascii');
    expect(() => decodePeaks(buf)).toThrow();
  });

  it('版違いはエラー', () => {
    const buf = encodePeaks({ bucketMicros: 1, durationMs: 1, data: new Int8Array(2) });
    buf.writeUInt16LE(99, 4);
    expect(() => decodePeaks(buf)).toThrow();
  });

  it('長さ不足（ヘッダ未満・本体不足）はエラー', () => {
    expect(() => decodePeaks(Buffer.alloc(10))).toThrow();
    const buf = encodePeaks({ bucketMicros: 1, durationMs: 1, data: new Int8Array(4) });
    expect(() => decodePeaks(buf.subarray(0, buf.length - 1))).toThrow();
  });

  it('奇数長の data は拒否する', () => {
    expect(() => encodePeaks({ bucketMicros: 1, durationMs: 1, data: new Int8Array(3) })).toThrow();
  });
});
