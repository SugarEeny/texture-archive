import { describe, it, expect } from 'vitest';
import { fileProgressPct, rowSeekMs, rowResumeMs } from './trackList';

type TrackFile = {
  fileIndex: number;
  fileName: string | null;
  length: number | null;
  position?: number | null;
  isFinished?: boolean;
};

describe('fileProgressPct', () => {
  it('isFinished=true → 100', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: 30000,
      isFinished: true
    };
    expect(fileProgressPct(f)).toBe(100);
  });

  it('途中まで → position/length*100', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: 30000,
      isFinished: false
    };
    expect(fileProgressPct(f)).toBe(50);
  });

  it('position=null → 0', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: null,
      isFinished: false
    };
    expect(fileProgressPct(f)).toBe(0);
  });

  it('length=null → 0', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: null,
      position: 30000,
      isFinished: false
    };
    expect(fileProgressPct(f)).toBe(0);
  });

  it('length=0 → 0（除算ゼロ防止）', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 0,
      position: 0,
      isFinished: false
    };
    expect(fileProgressPct(f)).toBe(0);
  });

  it('position > length → 100 にクランプ', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: 99999,
      isFinished: false
    };
    expect(fileProgressPct(f)).toBe(100);
  });
});

describe('rowSeekMs', () => {
  it('length=60000, fraction=0.5 → 30000', () => {
    expect(rowSeekMs(60000, 0.5)).toBe(30000);
  });

  it('fraction=1 → length と一致する', () => {
    expect(rowSeekMs(90000, 1)).toBe(90000);
  });

  it('fraction=0 → 0', () => {
    expect(rowSeekMs(60000, 0)).toBe(0);
  });
});

describe('rowResumeMs', () => {
  it('isFinished=true → 0（見直し用先頭再生）', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: 60000,
      isFinished: true
    };
    expect(rowResumeMs(f)).toBe(0);
  });

  it('未完了: position を返す', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: 30000,
      isFinished: false
    };
    expect(rowResumeMs(f)).toBe(30000);
  });

  it('position=null → 0', () => {
    const f: TrackFile = {
      fileIndex: 0,
      fileName: null,
      length: 60000,
      position: null,
      isFinished: false
    };
    expect(rowResumeMs(f)).toBe(0);
  });

  it('position 未指定 → 0', () => {
    const f: TrackFile = { fileIndex: 0, fileName: null, length: 60000, isFinished: false };
    expect(rowResumeMs(f)).toBe(0);
  });
});
