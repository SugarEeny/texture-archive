// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  buildFullPeaksArgs,
  buildWindowPeaksArgs,
  FULL_SAMPLE_RATE,
  FULL_SAMPLES_PER_BUCKET,
  WINDOW_SAMPLE_RATE
} from './peaksArgs';
import { PEAKS_BUCKET_MICROS } from '../../../../src/types/waveform';

describe('peaksArgs', () => {
  it('全体用: 24kHz モノ s16le を標準出力へ。1 区間 = 10ms', () => {
    const args = buildFullPeaksArgs('/a/b.mp4', 2);
    expect(args).toEqual([
      '-v',
      'error',
      '-nostdin',
      '-i',
      '/a/b.mp4',
      '-map',
      '0:a:2',
      '-vn',
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      '-'
    ]);
    expect((FULL_SAMPLES_PER_BUCKET / FULL_SAMPLE_RATE) * 1_000_000).toBe(PEAKS_BUCKET_MICROS);
  });

  it('窓用: -ss / -t を入力側に置き、48kHz モノ', () => {
    const args = buildWindowPeaksArgs('/a/b.mp4', 1, 12.5, 3);
    expect(args.slice(0, 8)).toEqual(['-v', 'error', '-nostdin', '-ss', '12.5', '-t', '3', '-i']);
    expect(args).toContain('0:a:1');
    expect(args.slice(args.indexOf('-ar'), args.indexOf('-ar') + 2)).toEqual([
      '-ar',
      String(WINDOW_SAMPLE_RATE)
    ]);
    expect(args.at(-1)).toBe('-');
  });

  it('どちらも -c:a copy を出さない', () => {
    for (const a of [buildFullPeaksArgs('/x', 0), buildWindowPeaksArgs('/x', 0, 0, 1)]) {
      expect(a).not.toContain('copy');
      expect(a).not.toContain('-c:a');
    }
  });
});
