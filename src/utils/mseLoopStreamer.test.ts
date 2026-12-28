// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMediaSource } from '../test-utils/fakeMediaSource';
import { attachMseLoop, type StreamerFatalReason } from './mseLoopStreamer';

// 周期 6 秒を 2 秒ずつ 3 断片に分けた目次。追記データの先頭 1 バイトが断片番号（255 = init）
const parts = [{ startSec: 0 }, { startSec: 2 }, { startSec: 4 }];
const INIT = 255;
const bytes = (n: number) => new Uint8Array([n]).buffer;
const describeData = (data: ArrayBuffer) => {
  const n = new Uint8Array(data)[0];
  return n === INIT ? null : { startSec: parts[n].startSec, durationSec: 2 };
};

function setup(opts: { managed?: boolean; addSourceBufferThrows?: boolean } = {}) {
  const managed = opts.managed ?? true;
  const holder: { ms: FakeMediaSource | null } = { ms: null };
  class MS extends FakeMediaSource {
    constructor() {
      super({ describe: describeData });
      holder.ms = this;
    }
    addSourceBuffer(mime: string) {
      if (opts.addSourceBufferThrows) throw new Error('unsupported');
      return super.addSourceBuffer(mime);
    }
  }
  const urlApi = { createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() };
  const env = managed ? { ManagedMediaSource: MS, URL: urlApi } : { MediaSource: MS, URL: urlApi };

  const video = document.createElement('video');
  video.load = vi.fn();
  video.pause = vi.fn();
  video.play = vi.fn(() => Promise.resolve());
  video.disableRemotePlayback = false;
  const flags = { paused: true };
  Object.defineProperty(video, 'paused', { get: () => flags.paused, configurable: true });

  const hang = { on: false };
  const fetchPart = vi.fn((i: number) =>
    hang.on ? new Promise<ArrayBuffer>(() => {}) : Promise.resolve(bytes(i))
  );
  const fetchInit = vi.fn(() => Promise.resolve(bytes(INIT)));
  const onFatal = vi.fn<(r: StreamerFatalReason) => void>();
  const onIteration = vi.fn();
  const attach = () =>
    attachMseLoop({
      video,
      clip: { periodSec: 6, parts, mime: 'video/mp4; codecs="avc1.64001f"' },
      fetchInit,
      fetchPart,
      onFatal,
      onIteration,
      env
    });
  // sourceopen を待つ前提なので、attach を始めてから open() する
  const attachAndOpen = async () => {
    const p = attach();
    holder.ms?.open();
    const handle = await p;
    return { handle, ms: holder.ms as FakeMediaSource, sb: holder.ms!.sourceBuffers[0] };
  };
  return {
    video,
    flags,
    fetchPart,
    fetchInit,
    onFatal,
    onIteration,
    urlApi,
    attach,
    attachAndOpen,
    holder,
    hang
  };
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('attachMseLoop', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('再生開始前に先読み（init + 3 秒先まで）が入った状態で resolve する', async () => {
    const t = setup();
    const { sb } = await t.attachAndOpen();
    expect(t.video.src).toContain('blob:fake');
    expect(sb.appendLog.map((l) => l.range)).toEqual([
      null,
      { start: 0, end: 2 },
      { start: 2, end: 4 }
    ]);
  });

  it('MediaSource の duration を長い有限値にして、先読みの端でシークが切り詰められないようにする', async () => {
    // duration は追記した範囲の端までしか伸びず、ブラウザは currentTime をそこへクランプする。
    // 無限だと仕様上 seekable = buffered になり、やはり先読みの端で止まる（Chrome で実測）
    const t = setup();
    const { ms } = await t.attachAndOpen();
    expect(Number.isFinite(ms.duration)).toBe(true);
    expect(ms.duration).toBeGreaterThanOrEqual(24 * 3600);
  });

  it('ManagedMediaSource のとき disableRemotePlayback を付け、detach で元へ戻す', async () => {
    const t = setup({ managed: true });
    const { handle } = await t.attachAndOpen();
    expect(t.video.disableRemotePlayback).toBe(true);
    handle.detach();
    expect(t.video.disableRemotePlayback).toBe(false);
  });

  it('MediaSource のときは disableRemotePlayback に触らない', async () => {
    const t = setup({ managed: false });
    const { handle } = await t.attachAndOpen();
    expect(t.video.disableRemotePlayback).toBe(false);
    handle.detach();
    expect(t.video.disableRemotePlayback).toBe(false);
  });

  it('endstreaming で止まり、startstreaming で再開する', async () => {
    const t = setup();
    const { ms } = await t.attachAndOpen();
    t.video.currentTime = 1.5;
    ms.endStreaming();
    await vi.advanceTimersByTimeAsync(600);
    expect(t.fetchPart).toHaveBeenCalledTimes(2);
    ms.startStreaming();
    await vi.advanceTimersByTimeAsync(10);
    expect(t.fetchPart).toHaveBeenCalledTimes(3);
  });

  it('bufferedchange で範囲が消されたら付け直す（resync）', async () => {
    const t = setup();
    const { sb } = await t.attachAndOpen();
    // 再生位置 1 は残る範囲の中・先読みも足りているので、resync が無ければ何も追記されない
    t.video.currentTime = 1;
    sb.evict(2, 4);
    await vi.advanceTimersByTimeAsync(300);
    // 再生位置の断片 0 から先読みぶん（0, 1）を付け直す。resync が無ければ idle で増えない
    expect(t.fetchPart.mock.calls.map(([i]) => i)).toEqual([0, 1, 0, 1]);
  });

  it('自分の掃除（再生位置より後ろの remove）の bufferedchange では付け直さない', async () => {
    // WebKit は自分の remove にも bufferedchange を出す。付け直すと再生中の断片から取り直して
    // 上書きし、断片ごとに途切れる（iPhone の 4K で実際に起きた）
    const t = setup();
    const { sb } = await t.attachAndOpen();
    t.video.currentTime = 3; // 先頭 0〜1 が後ろ 2 秒より前になり掃除される・先読みで断片 2 を足す
    await vi.advanceTimersByTimeAsync(600);
    expect(sb.removeLog.length).toBeGreaterThan(0);
    expect(t.fetchPart.mock.calls.map(([i]) => i)).toEqual([0, 1, 2]);
  });

  it('再生位置より後ろだけが退避された bufferedchange では付け直さない', async () => {
    const t = setup();
    const { sb } = await t.attachAndOpen();
    t.video.currentTime = 1;
    sb.evict(0, 0.5);
    await vi.advanceTimersByTimeAsync(300);
    expect(t.fetchPart.mock.calls.map(([i]) => i)).toEqual([0, 1]);
  });

  it('消された範囲の無い bufferedchange（追記だけ）では付け直さない', async () => {
    const t = setup();
    const { sb } = await t.attachAndOpen();
    t.video.currentTime = 1;
    sb.dispatchEvent(Object.assign(new Event('bufferedchange'), { removedRanges: { length: 0 } }));
    await vi.advanceTimersByTimeAsync(300);
    expect(t.fetchPart).toHaveBeenCalledTimes(2);
  });

  it('seeking で付け直す（resync）', async () => {
    const t = setup();
    await t.attachAndOpen();
    t.video.currentTime = 1;
    t.video.dispatchEvent(new Event('seeking'));
    await vi.advanceTimersByTimeAsync(10);
    // 再生位置の断片 0 から先読みぶん（0, 1）を付け直す。resync が無ければ idle で増えない
    expect(t.fetchPart.mock.calls.map(([i]) => i)).toEqual([0, 1, 0, 1]);
  });

  it('timeupdate で周回が増えたら onIteration を呼ぶ', async () => {
    const t = setup();
    await t.attachAndOpen();
    t.video.currentTime = 7;
    t.video.dispatchEvent(new Event('timeupdate'));
    expect(t.onIteration).toHaveBeenCalledWith(1);
  });

  describe('前面への復帰', () => {
    it('再生中なら一旦止め、先読みが溜まってから play する', async () => {
      const t = setup();
      await t.attachAndOpen();
      t.flags.paused = false;
      t.video.currentTime = 3.5; // 連続して持っているのは 0.5 秒だけ
      setVisibility('visible');
      expect(t.video.pause).toHaveBeenCalled();
      expect(t.video.play).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(600);
      expect(t.video.play).toHaveBeenCalledTimes(1);
    });

    it('溜まらなくても 5 秒待ったら play を試みる', async () => {
      const t = setup();
      await t.attachAndOpen();
      t.hang.on = true;
      t.flags.paused = false;
      t.video.currentTime = 3.5;
      setVisibility('visible');
      await vi.advanceTimersByTimeAsync(4800);
      expect(t.video.play).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(600);
      expect(t.video.play).toHaveBeenCalledTimes(1);
    });

    it('一時停止中は何もしない', async () => {
      const t = setup();
      await t.attachAndOpen();
      setVisibility('visible');
      expect(t.video.pause).not.toHaveBeenCalled();
    });
  });

  it('detach でリスナー・タイマーを解除し、src を外して objectURL を解放する（二重でも無害）', async () => {
    const t = setup();
    const { handle } = await t.attachAndOpen();
    handle.detach();
    handle.detach();
    expect(t.urlApi.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(t.urlApi.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    expect(t.video.hasAttribute('src')).toBe(false);
    expect(t.video.load).toHaveBeenCalled();

    t.fetchPart.mockClear();
    t.video.currentTime = 1.5;
    t.video.dispatchEvent(new Event('timeupdate'));
    t.video.dispatchEvent(new Event('seeking'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.fetchPart).not.toHaveBeenCalled();
  });

  describe('onFatal は 1 回だけ', () => {
    it('feeder の失敗の後に video の error が来ても 1 回', async () => {
      const t = setup();
      t.fetchInit.mockRejectedValue(new Error('x'));
      await t.attachAndOpen();
      t.video.dispatchEvent(new Event('error'));
      expect(t.onFatal).toHaveBeenCalledTimes(1);
      expect(t.onFatal).toHaveBeenCalledWith('init');
    });

    it('video の error', async () => {
      const t = setup();
      await t.attachAndOpen();
      t.video.dispatchEvent(new Event('error'));
      t.video.dispatchEvent(new Event('error'));
      expect(t.onFatal).toHaveBeenCalledTimes(1);
      expect(t.onFatal).toHaveBeenCalledWith('video-error');
    });

    it('sourceopen が来なければタイムアウト', async () => {
      const t = setup();
      const p = t.attach();
      await vi.advanceTimersByTimeAsync(5100);
      await p;
      expect(t.onFatal).toHaveBeenCalledTimes(1);
      expect(t.onFatal).toHaveBeenCalledWith('sourceopen-timeout');
    });

    it('addSourceBuffer の例外', async () => {
      const t = setup({ addSourceBufferThrows: true });
      await t.attachAndOpen();
      expect(t.onFatal).toHaveBeenCalledTimes(1);
      expect(t.onFatal).toHaveBeenCalledWith('add-source-buffer');
    });
  });
});
