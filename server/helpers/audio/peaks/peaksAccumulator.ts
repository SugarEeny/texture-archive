/**
 * ffmpeg の `-f s16le -ac 1` 出力を逐次受け取り、区間ごとの min/max を Int8 に集計する。
 * Int8 は s16 >> 8（-128..127）。チャンク境界と奇数バイトは持ち越す。
 *
 * - fixed(samplesPerBucket): 全体用。区間の長さが固定で、数は入力の長さ次第（端数区間も出す）
 * - forCount(totalSamples, n): 窓用。期待する総サンプル数を n 区間へ均等に割り、必ず n 区間を返す
 */
export class PeaksAccumulator {
  private readonly out: number[] = [];
  private carry: Buffer | null = null;
  private sampleIndex = 0;
  private curBucket = -1;
  private curMin = 0;
  private curMax = 0;

  private constructor(
    private readonly bucketOf: (sampleIndex: number) => number,
    private readonly fixedCount: number | null,
    private readonly maxSamples: number
  ) {}

  static fixed(samplesPerBucket: number): PeaksAccumulator {
    return new PeaksAccumulator((i) => Math.floor(i / samplesPerBucket), null, Infinity);
  }

  static forCount(totalSamples: number, n: number): PeaksAccumulator {
    return new PeaksAccumulator(
      (i) => Math.min(n - 1, Math.floor((i * n) / totalSamples)),
      n,
      totalSamples
    );
  }

  /** これまでに読んだサンプル数 */
  get totalSamples(): number {
    return this.sampleIndex;
  }

  push(chunk: Buffer): void {
    let buf = chunk;
    if (this.carry) {
      buf = Buffer.concat([this.carry, chunk]);
      this.carry = null;
    }
    const usable = buf.length - (buf.length % 2);
    if (usable < buf.length) this.carry = Buffer.from(buf.subarray(usable));
    for (let off = 0; off < usable && this.sampleIndex < this.maxSamples; off += 2) {
      const v = buf.readInt16LE(off) >> 8;
      const b = this.bucketOf(this.sampleIndex);
      if (b !== this.curBucket) {
        this.flushCurrent();
        this.curBucket = b;
        this.curMin = v;
        this.curMax = v;
      } else {
        if (v < this.curMin) this.curMin = v;
        if (v > this.curMax) this.curMax = v;
      }
      this.sampleIndex++;
    }
  }

  /** 端数区間を確定して [min,max,...] を返す。窓モードは n 区間に 0 埋めする */
  finish(): Int8Array {
    this.flushCurrent();
    this.curBucket = -1;
    if (this.fixedCount !== null) {
      while (this.out.length < this.fixedCount * 2) this.out.push(0);
    }
    return Int8Array.from(this.out);
  }

  private flushCurrent(): void {
    if (this.curBucket < 0) return;
    // 窓モードで途中の区間が空になった（入力不足）場合は 0 で埋めて位置を保つ
    while (this.out.length < this.curBucket * 2) this.out.push(0);
    this.out.push(this.curMin, this.curMax);
  }
}
