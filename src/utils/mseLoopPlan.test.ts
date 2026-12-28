import { describe, expect, it } from 'vitest';
import {
  continuousBufferedAhead,
  planAppend,
  planQuotaRetry,
  planTrim,
  shouldResumePlayback,
  type AppendInput
} from './mseLoopPlan';

// 周期 6 秒を 3 断片（0-2 / 2-4 / 4-6）に分けた目次
const parts = [{ startSec: 0 }, { startSec: 2 }, { startSec: 4 }];
const periodSec = 6;

const base = (over: Partial<AppendInput> = {}): AppendInput => ({
  parts,
  periodSec,
  last: { iteration: 0, partIndex: 0 },
  mediaNow: 0,
  buffered: [{ start: 0, end: 2 }],
  ...over
});

describe('planAppend', () => {
  it('先読みが足りなければ直前の次の断片を同じ周回で追記する（offset は変えない）', () => {
    expect(planAppend(base({ last: { iteration: 0, partIndex: 0 } }))).toEqual({
      kind: 'append',
      iteration: 0,
      partIndex: 1,
      timestampOffsetSec: 0,
      offsetChanged: false
    });
  });

  it('最後の断片の次は次の周回の 0 番で、timestampOffset = (k+1)*period を付け直す', () => {
    const r = planAppend(
      base({
        last: { iteration: 0, partIndex: 2 },
        mediaNow: 5,
        buffered: [{ start: 0, end: 6 }]
      })
    );
    expect(r).toEqual({
      kind: 'append',
      iteration: 1,
      partIndex: 0,
      timestampOffsetSec: 6,
      offsetChanged: true
    });
  });

  it('直前の断片の終わりが mediaNow + lookahead 以上なら追記しない', () => {
    // 断片 1 の終わり = 4。mediaNow 1 + 3 = 4 ちょうどで idle
    const r = planAppend(
      base({ last: { iteration: 0, partIndex: 1 }, mediaNow: 1, buffered: [{ start: 0, end: 4 }] })
    );
    expect(r).toEqual({ kind: 'idle' });
  });

  it('lookahead は設定で変えられる', () => {
    const r = planAppend(
      base({ last: { iteration: 0, partIndex: 1 }, mediaNow: 1, buffered: [{ start: 0, end: 4 }] }),
      { lookaheadSec: 5 }
    );
    expect(r.kind).toBe('append');
  });

  it('buffered の end が境目の数 ms 手前で切れていても、直前の位置から進める（同じ断片を繰り返さない）', () => {
    // 断片 0 を追記済みだが buffered は音声との共通部分で 1.995 までしか無い
    const r = planAppend(base({ buffered: [{ start: 0, end: 1.995 }] }));
    expect(r).toMatchObject({ kind: 'append', iteration: 0, partIndex: 1 });
    // 断片 1 を追記した後も同様に 2 → 3 へ進む
    const r2 = planAppend(
      base({
        last: { iteration: 0, partIndex: 1 },
        mediaNow: 1.5,
        buffered: [{ start: 0, end: 3.996 }]
      })
    );
    expect(r2).toMatchObject({ kind: 'append', iteration: 0, partIndex: 2 });
  });

  it('追記履歴が無ければ再生位置を含む断片から始める', () => {
    const r = planAppend(base({ last: null, mediaNow: 0, buffered: [] }));
    expect(r).toMatchObject({ kind: 'append', iteration: 0, partIndex: 0, offsetChanged: true });
  });

  it('再生位置が buffered のどの範囲にも無ければ、その位置を含む周回・断片から付け直す', () => {
    // 周回 2 の 2 つ目の断片（media 14〜16）へシーク
    const r = planAppend(base({ last: { iteration: 0, partIndex: 1 }, mediaNow: 14.5 }));
    expect(r).toEqual({
      kind: 'append',
      iteration: 2,
      partIndex: 1,
      timestampOffsetSec: 12,
      offsetChanged: true,
      resync: true
    });
  });

  it('範囲の外でも許容 0.1 秒以内なら飛んだとみなさない', () => {
    const r = planAppend(
      base({
        last: { iteration: 0, partIndex: 0 },
        mediaNow: 0.05,
        buffered: [{ start: 0.1, end: 2 }]
      })
    );
    expect(r).toMatchObject({ kind: 'append', partIndex: 1 });
    expect(r).not.toHaveProperty('resync');
  });

  it('直前に追記した位置が mediaNow より前（退避で消された）なら付け直す', () => {
    const r = planAppend(
      base({
        last: { iteration: 0, partIndex: 0 },
        mediaNow: 2.5,
        buffered: [{ start: 2.5, end: 3 }]
      })
    );
    expect(r).toMatchObject({ kind: 'append', iteration: 0, partIndex: 1, resync: true });
  });

  it('周回の境目ちょうどの再生位置は次の周回の 0 番断片', () => {
    const r = planAppend(base({ last: null, mediaNow: 6, buffered: [] }));
    expect(r).toMatchObject({ iteration: 1, partIndex: 0, timestampOffsetSec: 6 });
  });
});

describe('planTrim', () => {
  it('先頭が mediaNow - keepBehind より前なら [0, mediaNow - 1) を消す', () => {
    expect(planTrim([{ start: 0, end: 10 }], 5)).toEqual({ startSec: 0, endSec: 4 });
  });

  it('先頭が閾値以内なら消さない', () => {
    expect(planTrim([{ start: 3, end: 10 }], 5)).toBeNull();
    expect(planTrim([{ start: 3.5, end: 10 }], 5)).toBeNull();
  });

  it('buffered が空、または消す範囲が無ければ null', () => {
    expect(planTrim([], 5)).toBeNull();
    expect(planTrim([{ start: 0, end: 10 }], 0.5)).toBeNull();
  });

  it('閾値は設定で変えられる', () => {
    expect(planTrim([{ start: 3, end: 10 }], 5, { keepBehindSec: 1 })).toEqual({
      startSec: 0,
      endSec: 4
    });
  });
});

describe('planQuotaRetry', () => {
  it('3 回までは [0, mediaNow - 1) を消してやり直す', () => {
    for (const count of [1, 2, 3]) {
      expect(planQuotaRetry(count, 10)).toEqual({
        kind: 'retry',
        remove: { startSec: 0, endSec: 9 }
      });
    }
  });

  it('4 回目は諦めて致命的失敗', () => {
    expect(planQuotaRetry(4, 10)).toEqual({ kind: 'fail' });
  });

  it('消すものが無い（mediaNow - 1 <= 0）なら初回でも即失敗', () => {
    expect(planQuotaRetry(1, 1)).toEqual({ kind: 'fail' });
    expect(planQuotaRetry(1, 0.2)).toEqual({ kind: 'fail' });
  });
});

describe('continuousBufferedAhead / shouldResumePlayback', () => {
  it('再生位置から連続する量を数える（小さな隙間はつなぐ）', () => {
    const buffered = [
      { start: 0, end: 2 },
      { start: 2.05, end: 3 }
    ];
    expect(continuousBufferedAhead(buffered, 1)).toBeCloseTo(2, 9);
  });

  it('大きな隙間の先は数えない・範囲外は 0', () => {
    expect(
      continuousBufferedAhead(
        [
          { start: 0, end: 2 },
          { start: 5, end: 9 }
        ],
        1
      )
    ).toBeCloseTo(1, 9);
    expect(continuousBufferedAhead([{ start: 0, end: 2 }], 4)).toBe(0);
  });

  it('1.5 秒未満なら待つ・以上なら再生してよい', () => {
    expect(shouldResumePlayback([{ start: 0, end: 2.4 }], 1)).toEqual({
      ready: false,
      aheadSec: expect.closeTo(1.4, 9)
    });
    expect(shouldResumePlayback([{ start: 0, end: 2.5 }], 1).ready).toBe(true);
  });
});
