// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { sortByTrackOrder, type TaggedFile } from './trackOrder';

const tagged = (
  name: string,
  trackNo: number | null,
  discNo: number | null = null
): TaggedFile => ({
  name,
  tags: { title: null, artist: null, album: null, trackNo, discNo }
});

describe('sortByTrackOrder', () => {
  it('全ファイルにトラック番号があればトラック順に並べ替える', () => {
    // ファイル名の自然順（a→b→c）とトラック順（3→1→2）が食い違う構成
    const files = [tagged('a.mp3', 3), tagged('b.mp3', 1), tagged('c.mp3', 2)];

    const sorted = sortByTrackOrder(files);

    expect(sorted?.map((f) => f.name)).toEqual(['b.mp3', 'c.mp3', 'a.mp3']);
  });

  it('トラック番号の無いファイルが1件でもあれば null を返す', () => {
    // 1件でも欠けると全体の順序が信用できないため、ファイル名順へ倒す
    const files = [tagged('a.mp3', 1), tagged('b.mp3', null), tagged('c.mp3', 3)];

    expect(sortByTrackOrder(files)).toBeNull();
  });

  it('トラック番号が重複していれば null を返す', () => {
    // 別アルバムの曲を寄せ集めた等でタグが信用できないケース。順序が一意に決まらない
    const files = [tagged('a.mp3', 1), tagged('b.mp3', 2), tagged('c.mp3', 2)];

    expect(sortByTrackOrder(files)).toBeNull();
  });

  it('複数ディスクではディスク番号を優先して並べ、トラック番号の重複を許容する', () => {
    // 2枚組では disc1/disc2 の両方に trackNo=1 が存在する
    const files = [
      tagged('d2t1.mp3', 1, 2),
      tagged('d1t2.mp3', 2, 1),
      tagged('d1t1.mp3', 1, 1),
      tagged('d2t2.mp3', 2, 2)
    ];

    const sorted = sortByTrackOrder(files);

    expect(sorted?.map((f) => f.name)).toEqual(['d1t1.mp3', 'd1t2.mp3', 'd2t1.mp3', 'd2t2.mp3']);
  });
});
