/**
 * MSE（MediaSource / SourceBuffer）の偽物。外部依存（ブラウザ API）の置き換えとしてだけ使う。
 * 断片の長さはテストが `describe` で与える（追記データ → 開始時刻と長さ）。
 */

export type FakePartInfo = { startSec: number; durationSec: number };

export type FakeSourceBufferOptions = {
  /** 追記データから断片の範囲を返す。null は初期化セグメント（範囲を作らない） */
  describe: (data: ArrayBuffer) => FakePartInfo | null;
  /** 範囲の終わりを手前へ削る秒数。音声と映像の共通部分で境目が数 ms 手前で切れる状況の再現 */
  shortfallSec?: number;
};

type Range = { start: number; end: number };

/** BufferedChangeEvent の removedRanges（TimeRanges 相当） */
function removedRangesOf(start: number, end: number) {
  return { length: 1, start: () => start, end: () => end };
}

function quotaError() {
  return new DOMException('buffer full', 'QuotaExceededError');
}

export class FakeSourceBuffer extends EventTarget {
  timestampOffset = 0;
  updating = false;
  /** 追記の記録（timestampOffset と、作った範囲。初期化セグメントは range=null） */
  appendLog: { offsetSec: number; range: Range | null }[] = [];
  /** remove の記録 */
  removeLog: Range[] = [];
  private ranges: Range[] = [];
  private quotaFailures = 0;

  constructor(private readonly opts: FakeSourceBufferOptions) {
    super();
  }

  get buffered() {
    const r = this.ranges;
    return { length: r.length, start: (i: number) => r[i].start, end: (i: number) => r[i].end };
  }

  /** 次の n 回の appendBuffer が QuotaExceededError を同期的に投げる */
  failNextAppends(n: number) {
    this.quotaFailures = n;
  }

  appendBuffer(data: ArrayBuffer) {
    if (this.updating) throw new DOMException('updating', 'InvalidStateError');
    if (this.quotaFailures > 0) {
      this.quotaFailures -= 1;
      throw quotaError();
    }
    const info = this.opts.describe(data);
    const range = info && {
      start: this.timestampOffset + info.startSec,
      end: this.timestampOffset + info.startSec + info.durationSec - (this.opts.shortfallSec ?? 0)
    };
    this.appendLog.push({ offsetSec: this.timestampOffset, range });
    this.finishLater(() => range && this.add(range));
  }

  remove(start: number, end: number) {
    if (this.updating) throw new DOMException('updating', 'InvalidStateError');
    this.removeLog.push({ start, end });
    // WebKit の ManagedMediaSource は、自分の remove で消した範囲にも bufferedchange を出す
    this.finishLater(() => {
      this.cut(start, end);
      this.dispatchRemoved(start, end);
    });
  }

  /** ブラウザの退避・外部要因で範囲が消えた状況。bufferedchange 相当の Event を発火する */
  evict(start: number, end: number) {
    this.cut(start, end);
    this.dispatchRemoved(start, end);
  }

  /** 実物の BufferedChangeEvent と同じく、消えた範囲を removedRanges で持つ */
  private dispatchRemoved(start: number, end: number) {
    this.dispatchEvent(
      Object.assign(new Event('bufferedchange'), { removedRanges: removedRangesOf(start, end) })
    );
  }

  private finishLater(apply: () => void) {
    this.updating = true;
    this.dispatchEvent(new Event('updatestart'));
    queueMicrotask(() => {
      apply();
      this.updating = false;
      this.dispatchEvent(new Event('update'));
      this.dispatchEvent(new Event('updateend'));
    });
  }

  private add(range: Range) {
    const merged: Range[] = [];
    let cur = { ...range };
    for (const r of [...this.ranges].sort((a, b) => a.start - b.start)) {
      if (r.end < cur.start - 1e-9 || r.start > cur.end + 1e-9) merged.push(r);
      else cur = { start: Math.min(cur.start, r.start), end: Math.max(cur.end, r.end) };
    }
    this.ranges = [...merged, cur].sort((a, b) => a.start - b.start);
  }

  private cut(start: number, end: number) {
    this.ranges = this.ranges.flatMap((r) => {
      if (r.end <= start || r.start >= end) return [r];
      const out: Range[] = [];
      if (r.start < start) out.push({ start: r.start, end: start });
      if (r.end > end) out.push({ start: end, end: r.end });
      return out;
    });
  }
}

export class FakeMediaSource extends EventTarget {
  readyState: 'closed' | 'open' | 'ended' = 'closed';
  sourceBuffers: FakeSourceBuffer[] = [];
  duration = Number.NaN;

  constructor(private readonly bufferOptions: FakeSourceBufferOptions) {
    super();
  }

  addSourceBuffer(_mime: string): FakeSourceBuffer {
    const sb = new FakeSourceBuffer(this.bufferOptions);
    this.sourceBuffers.push(sb);
    return sb;
  }

  /** sourceopen を外から発火する */
  open() {
    this.readyState = 'open';
    this.dispatchEvent(new Event('sourceopen'));
  }

  /** ManagedMediaSource の startstreaming / endstreaming を外から発火する */
  startStreaming() {
    this.dispatchEvent(new Event('startstreaming'));
  }

  endStreaming() {
    this.dispatchEvent(new Event('endstreaming'));
  }
}
