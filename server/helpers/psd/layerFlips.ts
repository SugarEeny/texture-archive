/**
 * psd レイヤーパネルの「保存時から反転させたノード id」の集合を、URL クエリ値
 * （`GET .../layers/composite?f=<flip>`）として往復させるための符号化。
 *
 * **Node のグローバル（Buffer 等）に依存しない純粋関数。** フロントの
 * `src/types/psdLayers.ts`（手順10で作成予定）から type-only ではなく実体を
 * そのまま再 export し、ブラウザでも同じコードで符号化する想定のため
 * （`server/helpers/masterCsv/dto.ts` と同じ「外部 import を持たない」取り決め）。
 *
 * 表現: ノード id をビット位置とするビット集合 → 最小バイト列 → base64url
 * （RFC4648 §5、パディング無し、文字表は `-`/`_`）。
 * **正規形は「最小バイト列」**（末尾に全 0 のバイトを持たない） — encodeLayerFlips は
 * 常に正規形を返す。decodeLayerFlips は非正規形（末尾に冗長な 0 バイトを含む符号化）
 * も受理する。呼び出し側（API ルート、手順9予定）は
 * `encodeLayerFlips(decodeLayerFlips(f)) === f` が成り立たない入力を 400 として拒否する
 * 設計で、この非対称性はそのチェックを成立させるために意図したもの。
 */

/**
 * 想定される最大レイヤー数に安全マージンを掛けた上限（512 バイト = 4096 ビット）。
 * 上限が無いと、悪意ある長大な base64 文字列から巨大な Set を作らされる
 */
const MAX_BITS = 4096;
const MAX_BYTES = MAX_BITS / 8;

const BASE64URL_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

function assertValidId(id: number): void {
  if (!Number.isInteger(id) || id < 0) {
    throw new Error(`レイヤー id が不正です（0 以上の整数のみ）: ${id}`);
  }
  if (id >= MAX_BITS) {
    throw new Error(`レイヤー id が上限を超えています（${MAX_BITS} 未満のみ）: ${id}`);
  }
}

/** ビット集合を最小バイト列にする（末尾に全 0 のバイトを持たない） */
function idsToBytes(ids: ReadonlySet<number>): Uint8Array {
  let maxId = -1;
  for (const id of ids) {
    assertValidId(id);
    if (id > maxId) maxId = id;
  }
  if (maxId < 0) {
    throw new Error('flip 集合が空です');
  }
  const bytes = new Uint8Array((maxId >> 3) + 1);
  for (const id of ids) {
    bytes[id >> 3] |= 1 << (id & 7);
  }
  return bytes;
}

function bytesToIds(bytes: Uint8Array): Set<number> {
  const ids = new Set<number>();
  for (let byteIndex = 0; byteIndex < bytes.length; byteIndex++) {
    const byte = bytes[byteIndex];
    if (byte === 0) continue;
    for (let bitIndex = 0; bitIndex < 8; bitIndex++) {
      if (byte & (1 << bitIndex)) ids.add(byteIndex * 8 + bitIndex);
    }
  }
  return ids;
}

/** バイト列を MSB-first のビット連続列とみなし、6 bit ずつ base64url の 1 文字に変換する */
function bytesToBase64Url(bytes: Uint8Array): string {
  const totalBits = bytes.length * 8;
  const charCount = Math.ceil(totalBits / 6);
  let out = '';
  for (let charIndex = 0; charIndex < charCount; charIndex++) {
    let sixBits = 0;
    for (let k = 0; k < 6; k++) {
      const bitIndex = charIndex * 6 + k;
      let bit = 0;
      if (bitIndex < totalBits) {
        const byteIndex = bitIndex >> 3;
        const bitInByte = 7 - (bitIndex & 7);
        bit = (bytes[byteIndex] >> bitInByte) & 1;
      }
      sixBits = (sixBits << 1) | bit;
    }
    out += BASE64URL_CHARS[sixBits];
  }
  return out;
}

/**
 * base64url 文字列を bytesToBase64Url の逆変換でバイト列に戻す。
 * バイト境界に満たない末尾の余りビット（`encoded.length * 6` が 8 の倍数でない
 * 部分）は捨てる — encodeLayerFlips が作る文字列はその余りが必ず 0 だが、
 * 非正規形の入力（decodeLayerFlips は許容する）で 0 以外が来ても無視してよい
 */
function base64UrlToBytes(encoded: string): Uint8Array {
  const totalBits = encoded.length * 6;
  const byteLength = Math.floor(totalBits / 8);
  const bytes = new Uint8Array(byteLength);
  for (let charIndex = 0; charIndex < encoded.length; charIndex++) {
    const value = BASE64URL_CHARS.indexOf(encoded[charIndex]);
    for (let k = 0; k < 6; k++) {
      const bitIndex = charIndex * 6 + k;
      if (bitIndex >= byteLength * 8) break;
      const bit = (value >> (5 - k)) & 1;
      if (bit) {
        const byteIndex = bitIndex >> 3;
        const bitInByte = 7 - (bitIndex & 7);
        bytes[byteIndex] |= 1 << bitInByte;
      }
    }
  }
  return bytes;
}

/**
 * 反転集合（ノード id の Set）を正規形の base64url 文字列に符号化する。
 * 空集合・不正な id（負・非整数・{@link MAX_BITS} 以上）は throw する
 */
export function encodeLayerFlips(ids: ReadonlySet<number>): string {
  return bytesToBase64Url(idsToBytes(ids));
}

/**
 * base64url 文字列を反転集合（ノード id の Set）に復号する。
 * 空文字列・base64url 以外の文字・ビット数が {@link MAX_BITS} を超える入力は throw する。
 * 正規形でない入力（末尾に冗長な 0 バイトを含む等）は throw せず復号する
 * （正規形かどうかの判定は呼び出し側が encode(decode(x)) === x で行う）
 */
export function decodeLayerFlips(encoded: string): Set<number> {
  if (encoded.length === 0) {
    throw new Error('flip の符号化文字列が空です');
  }
  if (!BASE64URL_RE.test(encoded)) {
    throw new Error('flip の符号化文字列に base64url 以外の文字が含まれています');
  }
  const byteLength = Math.floor((encoded.length * 6) / 8);
  if (byteLength > MAX_BYTES) {
    throw new Error(`flip の符号化文字列のビット数が上限を超えています（最大 ${MAX_BITS} ビット）`);
  }
  return bytesToIds(base64UrlToBytes(encoded));
}
