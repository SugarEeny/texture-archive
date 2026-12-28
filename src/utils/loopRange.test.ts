import { describe, it, expect } from 'vitest';
import {
  LOOP_OFF,
  MIN_LOOP_SEC,
  markLoopPoint,
  loopFromBookmark,
  nudgeLoopEdge,
  crossedLoopEnd,
  formatLoopTime,
  loopLengthLabel,
  type LoopRange
} from './loopRange';

describe('LOOP_OFF', () => {
  it('初期状態は off・a/b が null・count が 0', () => {
    expect(LOOP_OFF).toEqual({ phase: 'off', a: null, b: null, count: 0 });
  });
});

describe('markLoopPoint', () => {
  it('off で押すと armed になり a に位置がセットされる', () => {
    expect(markLoopPoint(LOOP_OFF, 10, 100)).toEqual({
      phase: 'armed',
      a: 10,
      b: null,
      count: 0
    });
  });

  it('off での A 打刻は 0〜duration にクランプされる', () => {
    expect(markLoopPoint(LOOP_OFF, -5, 100).a).toBe(0);
    expect(markLoopPoint(LOOP_OFF, 150, 100).a).toBe(100);
  });

  it('armed で B を打つと looping になり a<b が確定する', () => {
    const armed = markLoopPoint(LOOP_OFF, 10, 100);
    expect(markLoopPoint(armed, 20, 100)).toEqual({
      phase: 'looping',
      a: 10,
      b: 20,
      count: 0
    });
  });

  it('armed で A より前の点を打つと入れ替わる', () => {
    const armed = markLoopPoint(LOOP_OFF, 20, 100);
    expect(markLoopPoint(armed, 10, 100)).toEqual({
      phase: 'looping',
      a: 10,
      b: 20,
      count: 0
    });
  });

  it('armed で A と近すぎる点(MIN_LOOP_SEC未満)を打つと armed のまま a は変わらない', () => {
    const armed = markLoopPoint(LOOP_OFF, 10, 100);
    const next = markLoopPoint(armed, 10.1, 100);
    expect(next).toBe(armed); // 同一参照のまま
  });

  it('境界値: 差がちょうど MIN_LOOP_SEC なら looping になる', () => {
    const armed = markLoopPoint(LOOP_OFF, 10, 100);
    const next = markLoopPoint(armed, 10 + MIN_LOOP_SEC, 100);
    expect(next.phase).toBe('looping');
  });

  it('looping で押すと off に戻る', () => {
    const looping: LoopRange = { phase: 'looping', a: 10, b: 20, count: 3 };
    expect(markLoopPoint(looping, 15, 100)).toEqual(LOOP_OFF);
  });

  it('duration が 0/NaN/Infinity のときはクランプせず t をそのまま使う', () => {
    expect(markLoopPoint(LOOP_OFF, 150, 0).a).toBe(150);
    expect(markLoopPoint(LOOP_OFF, 150, NaN).a).toBe(150);
    expect(markLoopPoint(LOOP_OFF, 150, Infinity).a).toBe(150);
  });
});

describe('loopFromBookmark', () => {
  it('ms を秒に変換し looping で返す', () => {
    expect(loopFromBookmark(1000, 3000, 100)).toEqual({
      phase: 'looping',
      a: 1,
      b: 3,
      count: 0
    });
  });

  it('差が MIN_LOOP_SEC 未満なら LOOP_OFF を返す（壊れたしおり）', () => {
    expect(loopFromBookmark(1000, 1100, 100)).toEqual(LOOP_OFF);
  });

  it('終了が開始より前（壊れたしおり）でも LOOP_OFF を返す', () => {
    expect(loopFromBookmark(3000, 1000, 100)).toEqual(LOOP_OFF);
  });

  it('duration を越える範囲は duration にクランプする', () => {
    expect(loopFromBookmark(90000, 150000, 100)).toEqual({
      phase: 'looping',
      a: 90,
      b: 100,
      count: 0
    });
  });

  it('duration が無効(0/NaN/Infinity)なときはクランプしない', () => {
    expect(loopFromBookmark(90000, 150000, 0)).toEqual({
      phase: 'looping',
      a: 90,
      b: 150,
      count: 0
    });
  });
});

describe('nudgeLoopEdge', () => {
  const looping: LoopRange = { phase: 'looping', a: 10, b: 20, count: 5 };

  it('looping 以外はそのまま返す（同一参照）', () => {
    expect(nudgeLoopEdge(LOOP_OFF, 'a', 1, 0.5, 100)).toBe(LOOP_OFF);
    const armed: LoopRange = { phase: 'armed', a: 5, b: null, count: 0 };
    expect(nudgeLoopEdge(armed, 'a', 1, 0.5, 100)).toBe(armed);
  });

  it('A を進める/戻す', () => {
    expect(nudgeLoopEdge(looping, 'a', 1, 0.5, 100).a).toBe(10.5);
    expect(nudgeLoopEdge(looping, 'a', -1, 0.5, 100).a).toBe(9.5);
  });

  it('B を進める/戻す', () => {
    expect(nudgeLoopEdge(looping, 'b', 1, 0.5, 100).b).toBe(20.5);
    expect(nudgeLoopEdge(looping, 'b', -1, 0.5, 100).b).toBe(19.5);
  });

  it('A は 0 未満にならない', () => {
    const near0: LoopRange = { phase: 'looping', a: 0.1, b: 20, count: 0 };
    expect(nudgeLoopEdge(near0, 'a', -1, 0.5, 100).a).toBe(0);
  });

  it('A は b - MIN_LOOP_SEC を越えない', () => {
    const tight: LoopRange = { phase: 'looping', a: 19.5, b: 20, count: 0 };
    expect(nudgeLoopEdge(tight, 'a', 1, 1, 100).a).toBe(round(20 - MIN_LOOP_SEC));
  });

  it('B は duration を越えない（有限のときのみ）', () => {
    expect(nudgeLoopEdge(looping, 'b', 1, 100, 100).b).toBe(100);
  });

  it('B は duration が無効(0)なら上限なしで動く', () => {
    expect(nudgeLoopEdge(looping, 'b', 1, 100, 0).b).toBe(120);
  });

  it('B は a + MIN_LOOP_SEC を下回らない', () => {
    const tight: LoopRange = { phase: 'looping', a: 10, b: 10.5, count: 0 };
    expect(nudgeLoopEdge(tight, 'b', -1, 1, 100).b).toBe(round(10 + MIN_LOOP_SEC));
  });

  it('step が 0/NaN/負のときは 0.1 秒を使う', () => {
    expect(nudgeLoopEdge(looping, 'a', 1, 0, 100).a).toBe(10.1);
    expect(nudgeLoopEdge(looping, 'a', 1, NaN, 100).a).toBe(10.1);
    expect(nudgeLoopEdge(looping, 'a', 1, -5, 100).a).toBe(10.1);
  });

  it('count は維持する（微調整でカウントを消さない）', () => {
    expect(nudgeLoopEdge(looping, 'a', 1, 0.5, 100).count).toBe(5);
    expect(nudgeLoopEdge(looping, 'b', -1, 0.5, 100).count).toBe(5);
  });

  it('浮動小数の誤差が溜まらないよう小数第3位で丸める', () => {
    const next = nudgeLoopEdge(looping, 'a', 1, 1 / 3, 100);
    expect(next.a).toBe(10.333);
  });

  function round(v: number): number {
    return Math.round(v * 1000) / 1000;
  }
});

describe('crossedLoopEnd', () => {
  it('prev<b かつ cur>=b の瞬間だけ true', () => {
    expect(crossedLoopEnd(1, 2, 1.5)).toBe(true);
    expect(crossedLoopEnd(1.4, 1.5, 1.5)).toBe(true);
  });

  it('越えた後の継続サンプル（prev>=b && cur>=b）は false', () => {
    expect(crossedLoopEnd(2, 3, 1.5)).toBe(false);
  });

  it('B より後ろへ明示シークした場合（prev も cur も b 以上）も false', () => {
    expect(crossedLoopEnd(5, 6, 1.5)).toBe(false);
  });

  it('越える前の継続サンプル（prev<b && cur<b）は false', () => {
    expect(crossedLoopEnd(0.5, 1, 1.5)).toBe(false);
  });

  it('b が null/NaN のときは false', () => {
    expect(crossedLoopEnd(1, 2, null)).toBe(false);
    expect(crossedLoopEnd(1, 2, NaN)).toBe(false);
  });
});

describe('formatLoopTime', () => {
  it('基本パターン', () => {
    expect(formatLoopTime(0)).toBe('0:00.0');
    expect(formatLoopTime(24.7)).toBe('0:24.7');
    expect(formatLoopTime(130.44)).toBe('2:10.4');
  });

  it('切り捨てで四捨五入しない', () => {
    expect(formatLoopTime(24.99)).toBe('0:24.9');
  });

  it('1時間以上は h:mm:ss.s', () => {
    expect(formatLoopTime(3600)).toBe('1:00:00.0');
    expect(formatLoopTime(3661.2)).toBe('1:01:01.2');
  });

  it('負値・NaN・Infinity は 0:00.0', () => {
    expect(formatLoopTime(-1)).toBe('0:00.0');
    expect(formatLoopTime(NaN)).toBe('0:00.0');
    expect(formatLoopTime(Infinity)).toBe('0:00.0');
  });
});

describe('loopLengthLabel', () => {
  it('looping なら「長さ ...」に count(回)を添える', () => {
    const range: LoopRange = { phase: 'looping', a: 10, b: 34.7, count: 12 };
    expect(loopLengthLabel(range)).toBe('長さ 0:24.7 · 12 回');
  });

  it('count が 0 のときは回数を出さない', () => {
    const range: LoopRange = { phase: 'looping', a: 10, b: 34.7, count: 0 };
    expect(loopLengthLabel(range)).toBe('長さ 0:24.7');
  });

  it('looping 以外は空文字', () => {
    expect(loopLengthLabel(LOOP_OFF)).toBe('');
    expect(loopLengthLabel({ phase: 'armed', a: 5, b: null, count: 0 })).toBe('');
  });
});
