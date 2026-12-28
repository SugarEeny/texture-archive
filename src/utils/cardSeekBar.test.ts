import { describe, it, expect } from 'vitest';
import { computeFileBoundaries } from './cardSeekBar';

const files2 = [
  { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
  { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
];
// total = 150000ms: file0=0–40%, file1=40–100%

const files3 = [
  { fileIndex: 0, fileName: 'ep1.mp4', length: 60000 },
  { fileIndex: 1, fileName: 'ep2.mp4', length: 60000 },
  { fileIndex: 2, fileName: 'ep3.mp4', length: 30000 }
];
// total = 150000ms: file0=0–40%, file1=40–80%, file2=80–100%

describe('computeFileBoundaries', () => {
  it('2ファイル: 累積長から startPct/endPct を計算する', () => {
    const result = computeFileBoundaries(files2)!;
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      fileIndex: 0,
      fileName: 'a.mp4',
      length: 60000,
      startPct: 0,
      endPct: 40
    });
    expect(result[1]).toEqual({
      fileIndex: 1,
      fileName: 'b.mp4',
      length: 90000,
      startPct: 40,
      endPct: 100
    });
  });

  it('3ファイル均等割り', () => {
    const equal = [
      { fileIndex: 0, fileName: 'a.mp4', length: 100 },
      { fileIndex: 1, fileName: 'b.mp4', length: 100 },
      { fileIndex: 2, fileName: 'c.mp4', length: 100 }
    ];
    const result = computeFileBoundaries(equal)!;
    expect(result[0].startPct).toBeCloseTo(0);
    expect(result[0].endPct).toBeCloseTo(33.33, 1);
    expect(result[1].startPct).toBeCloseTo(33.33, 1);
    expect(result[2].endPct).toBeCloseTo(100);
  });

  it('length=null のファイルがある場合は null を返す', () => {
    const files = [
      { fileIndex: 0, fileName: 'a.mp4', length: 100 },
      { fileIndex: 1, fileName: 'b.mp4', length: null }
    ];
    expect(computeFileBoundaries(files)).toBeNull();
  });

  it('ファイルが空の場合は空配列を返す', () => {
    expect(computeFileBoundaries([])).toEqual([]);
  });

  it('最後のファイルの endPct は必ず 100 になる（浮動小数点誤差を吸収）', () => {
    const result = computeFileBoundaries(files3);
    expect(result![result!.length - 1].endPct).toBe(100);
  });
});
