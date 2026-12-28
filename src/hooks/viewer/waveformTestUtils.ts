/**
 * 責務: 波形フックのテストで使う .peaks バイナリ / Response の組み立て（テスト専用）
 * 利用元: useWaveformPeaks.test.ts / useWaveformWindow.test.ts
 * 依存: types/waveform（形式の定数）
 * 注意: 本番コードから import しない
 */
import { PEAKS_FORMAT_VERSION, PEAKS_HEADER_BYTES } from '../../types/waveform';

/** テスト専用: .peaks バイナリを作る（bucketMicros と区間数。値は i % 100 の山） */
export function makePeaksBuffer(bucketMicros: number, count: number): ArrayBuffer {
  const buf = new ArrayBuffer(PEAKS_HEADER_BYTES + count * 2);
  const dv = new DataView(buf);
  'TAPK'.split('').forEach((c, i) => dv.setUint8(i, c.charCodeAt(0)));
  dv.setUint16(4, PEAKS_FORMAT_VERSION, true);
  dv.setUint32(8, bucketMicros, true);
  dv.setUint32(12, count, true);
  const body = new Int8Array(buf, PEAKS_HEADER_BYTES);
  for (let i = 0; i < count; i++) {
    body[i * 2] = -(i % 100);
    body[i * 2 + 1] = i % 100;
  }
  return buf;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

export function binResponse(buf: ArrayBuffer): Response {
  return new Response(buf, { status: 200 });
}
