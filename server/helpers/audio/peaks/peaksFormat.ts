import {
  PEAKS_FORMAT_VERSION,
  PEAKS_HEADER_BYTES,
  PEAKS_MAGIC
} from '../../../../src/types/waveform';

export interface PeaksBinary {
  /** 1 区間の長さ（µs） */
  bucketMicros: number;
  /** 集計した音声の長さ（ms） */
  durationMs: number;
  /** [min0, max0, min1, max1, ...]（長さ = 区間数 × 2） */
  data: Int8Array;
}

export interface DecodedPeaks extends PeaksBinary {
  count: number;
}

/** .peaks のバイナリを組み立てる（並びは src/types/waveform.ts の冒頭コメント） */
export function encodePeaks(p: PeaksBinary): Buffer {
  if (p.data.length % 2 !== 0) throw new Error('peaks の data は [min,max] の対でなければならない');
  const buf = Buffer.alloc(PEAKS_HEADER_BYTES + p.data.length);
  buf.write(PEAKS_MAGIC, 0, 'ascii');
  buf.writeUInt16LE(PEAKS_FORMAT_VERSION, 4);
  buf.writeUInt32LE(p.bucketMicros, 8);
  buf.writeUInt32LE(p.data.length / 2, 12);
  buf.writeUInt32LE(p.durationMs, 16);
  Buffer.from(p.data.buffer, p.data.byteOffset, p.data.byteLength).copy(buf, PEAKS_HEADER_BYTES);
  return buf;
}

/** 不正（magic / 版 / 長さ）は Error */
export function decodePeaks(buf: Buffer): DecodedPeaks {
  if (buf.length < PEAKS_HEADER_BYTES) throw new Error('peaks が短すぎる');
  if (buf.toString('ascii', 0, 4) !== PEAKS_MAGIC) throw new Error('peaks の magic が違う');
  if (buf.readUInt16LE(4) !== PEAKS_FORMAT_VERSION) throw new Error('peaks の版が違う');
  const count = buf.readUInt32LE(12);
  if (buf.length < PEAKS_HEADER_BYTES + count * 2) throw new Error('peaks の本体が足りない');
  const data = new Int8Array(count * 2);
  for (let i = 0; i < data.length; i++) data[i] = buf.readInt8(PEAKS_HEADER_BYTES + i);
  return {
    bucketMicros: buf.readUInt32LE(8),
    durationMs: buf.readUInt32LE(16),
    count,
    data
  };
}
