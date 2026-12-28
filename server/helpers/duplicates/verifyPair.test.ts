// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { VERIFY_MIN_POINTS } from './duplicateConstants';
import { verifyAudioPair, verifyImagePair } from './verifyPair';

/** 指定のビット数だけ違うハッシュを作る（先頭ニブルをずらす） */
const nudge = (hash: string, bits: number): string => {
  let out = hash;
  for (let i = 0; i < bits; i++) {
    const idx = i * 3; // 離れた位置のニブルを触る
    const n = parseInt(out[idx], 16) ^ 1;
    out = out.slice(0, idx) + n.toString(16) + out.slice(idx + 1);
  }
  return out;
};

// 互いに十分離れた（距離 > VERIFY_DISTANCE の）ハッシュを 20 個。
// 連番で作ると下位ビットしか違わず、無関係なはずの点まで一致してしまう
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260821);
const pool = Array.from({ length: 20 }, () =>
  Array.from({ length: 16 }, () => Math.floor(rnd() * 16).toString(16)).join('')
);

describe('verifyImagePair', () => {
  it('同じ代表点集合 → 全点一致・合格', () => {
    const pts = pool.slice(0, 16);
    const r = verifyImagePair({ hashes: pts }, { hashes: pts });
    expect(r.matched).toBe(16);
    expect(r.ratio).toBe(1);
    expect(r.verified).toBe(true);
  });

  it('無関係な代表点集合 → 不合格', () => {
    const r = verifyImagePair({ hashes: pool.slice(0, 16) }, { hashes: [pool[19]] });
    expect(r.matched).toBe(0);
    expect(r.verified).toBe(false);
  });

  it('少しだけ違う点も一致とみなす（再エンコードで下位ビットが揺れる）', () => {
    const pts = pool.slice(0, 16);
    const jittered = pts.map((h) => nudge(h, 3));
    const r = verifyImagePair({ hashes: pts }, { hashes: jittered });
    expect(r.matched).toBe(16);
    expect(r.verified).toBe(true);
  });

  it('同一ハッシュは畳んで数える（静止画的な動画で同じフレームが並ぶ）', () => {
    const r = verifyImagePair(
      { hashes: [pool[0], pool[0], pool[0], pool[1]] },
      { hashes: [pool[0], pool[1]] }
    );
    // ユニークは A が 2 点・B が 2 点
    expect(r.compared).toBe(2);
    expect(r.matched).toBe(2);
  });

  it('短編でも比率で判定できる（12 点しか取れない作品）', () => {
    // 実データの cbz には 12 ページの作品があり、代表点は 12 点しか取れない。
    // 「16 点中 8 点」のような絶対値だけの基準では永久に合格しない
    const a = pool.slice(0, 12);
    const b = [...pool.slice(0, 8), ...pool.slice(12, 16)];
    const r = verifyImagePair({ hashes: a }, { hashes: b });
    expect(r.compared).toBe(12);
    expect(r.matched).toBe(8);
    expect(r.ratio).toBeCloseTo(8 / 12);
    expect(r.verified).toBe(true); // 比率 0.67 は過半数を超える
  });

  it('一致が少なすぎれば不合格（下限を下回る）', () => {
    const a = pool.slice(0, 12);
    const b = [pool[0], pool[1], pool[12], pool[13]];
    const r = verifyImagePair({ hashes: a }, { hashes: b });
    expect(r.matched).toBeLessThan(VERIFY_MIN_POINTS);
    expect(r.verified).toBe(false);
  });

  it('比率が高くても点数が下限未満なら合格させない', () => {
    // 2 点しか無い作品同士が全一致しても、根拠として弱すぎる
    const r = verifyImagePair({ hashes: [pool[0], pool[1]] }, { hashes: [pool[0], pool[1]] });
    expect(r.ratio).toBe(1);
    expect(r.verified).toBe(false);
  });

  it('動画は尺が離れていれば不合格にする', () => {
    const pts = pool.slice(0, 16);
    const ok = verifyImagePair(
      { hashes: pts, durationMs: 600_000 },
      { hashes: pts, durationMs: 630_000 }
    );
    expect(ok.verified).toBe(true); // 5% 差は許容
    const ng = verifyImagePair(
      { hashes: pts, durationMs: 600_000 },
      { hashes: pts, durationMs: 900_000 }
    );
    expect(ng.verified).toBe(false); // 50% 差は別物
    expect(ng.reason).toContain('尺');
  });

  it('片方に代表点が無ければ判定しない', () => {
    const r = verifyImagePair({ hashes: [] }, { hashes: pool.slice(0, 16) });
    expect(r.verified).toBe(false);
    expect(r.compared).toBe(0);
  });

  it('根拠を文言で返す（画面に出して人が判断する材料にする）', () => {
    const pts = pool.slice(0, 16);
    expect(verifyImagePair({ hashes: pts }, { hashes: pts }).reason).toContain('16');
  });
});

describe('verifyAudioPair', () => {
  const words = (seed: number, n = 200): number[] => {
    const r = mulberry32(seed);
    return Array.from({ length: n }, () => (r() * 0x100000000) | 0);
  };
  const track = (fileIndex: number, seed: number) => ({ fileIndex, words: words(seed) });

  it('同じトラック集合 → 全トラック一致・合格', () => {
    const a = [track(0, 1), track(1, 2), track(2, 3)];
    const r = verifyAudioPair(a, a);
    expect(r.matched).toBe(3);
    expect(r.ratio).toBe(1);
    expect(r.verified).toBe(true);
  });

  it('別の音源同士 → 不合格', () => {
    const a = [track(0, 1), track(1, 2), track(2, 3)];
    const b = [track(0, 91), track(1, 92), track(2, 93)];
    const r = verifyAudioPair(a, b);
    expect(r.matched).toBe(0);
    expect(r.verified).toBe(false);
  });

  it('トラック数が違っても少ない側を分母にする', () => {
    // 分冊版と一括版のように、同じ作品でも収録数が違うことがある
    const a = [track(0, 1), track(1, 2), track(2, 3), track(3, 4)];
    const b = [track(0, 1), track(1, 2)];
    const r = verifyAudioPair(a, b);
    expect(r.compared).toBe(2);
    expect(r.matched).toBe(2);
    expect(r.verified).toBe(true);
  });

  it('一部のトラックだけ一致する場合は比率で判定する', () => {
    const a = [track(0, 1), track(1, 2), track(2, 3), track(3, 4)];
    const b = [track(0, 1), track(1, 2), track(2, 3), track(3, 94)];
    const r = verifyAudioPair(a, b);
    expect(r.matched).toBe(3);
    expect(r.ratio).toBeCloseTo(0.75);
    expect(r.verified).toBe(true);
  });

  it('1 つのトラックが相手の複数トラックに重複して数えられない', () => {
    // 同じ曲が 2 回入っている作品と、1 回だけの作品
    const a = [track(0, 1), track(1, 1)];
    const b = [track(0, 1)];
    const r = verifyAudioPair(a, b);
    expect(r.matched).toBeLessThanOrEqual(r.compared);
  });

  it('片方が空なら判定しない', () => {
    expect(verifyAudioPair([], [track(0, 1)]).verified).toBe(false);
    expect(verifyAudioPair([], [track(0, 1)]).compared).toBe(0);
  });

  it('根拠を文言で返す', () => {
    const a = [track(0, 1), track(1, 2), track(2, 3)];
    expect(verifyAudioPair(a, a).reason).toContain('3');
  });
});
