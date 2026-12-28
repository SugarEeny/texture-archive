import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeSourceBuffer } from '../test-utils/fakeMediaSource';
import { createMseLoopFeeder, type FeederFatalReason } from './mseLoopFeeder';

// 周期 6 秒を 2 秒ずつ 3 断片に分けた目次。追記データの先頭 1 バイトが断片番号（255 = init）
const parts = [{ startSec: 0 }, { startSec: 2 }, { startSec: 4 }];
const index = { periodSec: 6, parts };
const INIT = 255;
const bytes = (n: number) => new Uint8Array([n]).buffer;

function setup(opts: { shortfallSec?: number } = {}) {
  const sb = new FakeSourceBuffer({
    shortfallSec: opts.shortfallSec,
    describe: (data) => {
      const n = new Uint8Array(data)[0];
      return n === INIT ? null : { startSec: parts[n].startSec, durationSec: 2 };
    }
  });
  const state = { now: 0 };
  const fetchPart = vi.fn(async (i: number) => bytes(i));
  const fetchInit = vi.fn(async () => bytes(INIT));
  const onFatal = vi.fn<(reason: FeederFatalReason) => void>();
  const feeder = createMseLoopFeeder({
    sourceBuffer: sb,
    index,
    fetchInit,
    fetchPart,
    getMediaNow: () => state.now,
    onFatal
  });
  const ranges = () => sb.appendLog.map((l) => l.range && [l.range.start, l.range.end]);
  return { sb, state, fetchPart, fetchInit, onFatal, feeder, ranges };
}

describe('createMseLoopFeeder', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('start は init を 1 回追記し、3 秒先まで追記して止まる', async () => {
    await t.feeder.start();
    expect(t.fetchInit).toHaveBeenCalledTimes(1);
    expect(t.ranges()).toEqual([null, [0, 2], [2, 4]]);
    await t.feeder.tick();
    expect(t.fetchPart).toHaveBeenCalledTimes(2);
  });

  it('再生が進むと次の断片を追記し、最後の断片の次は次周回で timestampOffset = k*period', async () => {
    await t.feeder.start();
    t.state.now = 1.5;
    await t.feeder.tick();
    expect(t.ranges().at(-1)).toEqual([4, 6]);
    expect(t.sb.timestampOffset).toBe(0);

    t.state.now = 4.5;
    await t.feeder.tick();
    expect(t.sb.timestampOffset).toBe(6);
    expect(t.ranges().at(-1)).toEqual([6, 8]);
  });

  it('再生位置より 2 秒以上古い分を [0, now-1) で消す', async () => {
    await t.feeder.start();
    t.state.now = 3.5;
    await t.feeder.tick();
    expect(t.sb.removeLog).toEqual([{ start: 0, end: 2.5 }]);
  });

  it('容量超過は消して同じ断片をやり直す（3 回まで）', async () => {
    await t.feeder.start();
    t.sb.failNextAppends(3);
    t.state.now = 3.5;
    await t.feeder.tick();
    expect(t.onFatal).not.toHaveBeenCalled();
    expect(t.ranges()).toContainEqual([4, 6]);
    // 取得は断片ごとに 1 回だけ（init 後の 2 + 断片 2 と次周回の 0。やり直しで取り直さない）
    expect(t.fetchPart).toHaveBeenCalledTimes(4);
  });

  it('容量超過が 4 回目で onFatal', async () => {
    await t.feeder.start();
    t.sb.failNextAppends(4);
    t.state.now = 3.5;
    await t.feeder.tick();
    expect(t.onFatal).toHaveBeenCalledWith('quota');
  });

  it('退避で buffered が削られても、resync で再生位置の断片から付け直す', async () => {
    await t.feeder.start();
    t.state.now = 1;
    t.sb.evict(0, 4);
    t.feeder.resync();
    await t.feeder.tick();
    expect(t.ranges().slice(-2)).toEqual([
      [0, 2],
      [2, 4]
    ]);
  });

  it('シーク後は再生位置を含む周回・断片から付け直す', async () => {
    await t.feeder.start();
    t.state.now = 15; // 周回 2 の 2 つ目の断片
    t.feeder.resync();
    await t.feeder.tick();
    expect(t.sb.timestampOffset).toBe(12);
    expect(t.ranges().slice(-2)).toEqual([
      [14, 16],
      [16, 18]
    ]);
  });

  it('buffered が境目の数 ms 手前で切れても同じ断片を繰り返さない', async () => {
    t = setup({ shortfallSec: 0.005 });
    await t.feeder.start();
    t.state.now = 1.5;
    await t.feeder.tick();
    t.state.now = 3.5;
    await t.feeder.tick();
    expect(t.fetchPart.mock.calls.map(([i]) => i)).toEqual([0, 1, 2, 0]);
  });

  it('pause 中は取得も追記もしない・resume で再開', async () => {
    await t.feeder.start();
    t.fetchPart.mockClear();
    t.feeder.pause();
    t.state.now = 1.5;
    await t.feeder.tick();
    expect(t.fetchPart).not.toHaveBeenCalled();
    t.feeder.resume();
    await t.feeder.tick();
    expect(t.fetchPart).toHaveBeenCalledTimes(1);
  });

  it('dispose 後は tick が何もせず、進行中の取得の結果も捨てる', async () => {
    await t.feeder.start();
    const before = t.sb.appendLog.length;
    let release: (b: ArrayBuffer) => void = () => {};
    t.fetchPart.mockImplementationOnce(() => new Promise((r) => (release = r)));
    t.state.now = 1.5;
    const running = t.feeder.tick();
    await vi.waitFor(() => expect(t.fetchPart).toHaveBeenCalledTimes(3));
    t.feeder.dispose();
    release(bytes(2));
    await running;
    await t.feeder.tick();
    expect(t.sb.appendLog.length).toBe(before);
  });

  it('実行中の tick は多重実行しない', async () => {
    await t.feeder.start();
    t.state.now = 1.5;
    await Promise.all([t.feeder.tick(), t.feeder.tick()]);
    expect(t.fetchPart).toHaveBeenCalledTimes(3);
  });

  it('取得に失敗しても 2 回まで再試行する', async () => {
    t.fetchPart.mockRejectedValueOnce(new Error('x')).mockRejectedValueOnce(new Error('x'));
    await t.feeder.start();
    expect(t.fetchPart).toHaveBeenCalledTimes(4);
    expect(t.onFatal).not.toHaveBeenCalled();
  });

  it('取得の再試行が切れたら onFatal', async () => {
    t.fetchPart.mockRejectedValue(new Error('x'));
    await t.feeder.start();
    expect(t.fetchPart).toHaveBeenCalledTimes(3);
    expect(t.onFatal).toHaveBeenCalledWith('fetch');
  });

  it('init の取得が切れたら onFatal(init)', async () => {
    t.fetchInit.mockRejectedValue(new Error('x'));
    await t.feeder.start();
    expect(t.onFatal).toHaveBeenCalledWith('init');
    expect(t.fetchPart).not.toHaveBeenCalled();
  });
});
