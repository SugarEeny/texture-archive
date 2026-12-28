/**
 * 音声・動画のコンテナ形式を先頭のバイト列（マジックバイト）から判定する純関数。
 * 返すのは保存名に付ける拡張子。判定できなければ null（呼び出し側は bad-format で弾く）。
 *
 * 返しうる拡張子は `finalizeValidation.ts` の `ALLOWED_EXTENSIONS`（voice / audio / video）に
 * 含まれていなければならない（食い違うと finalize で弾かれる。テストで機械的に守る）。
 *
 * ## 関数の形
 * ID3 タグは長さが可変（カバー画像入りで数 MB）で、タグの後ろを見ないと mp3 か flac か決まらない。
 * そこで `sniffAudioFormat(head, afterId3?)` は先頭バッファに加えて「ID3 タグ終端から読んだ数バイト」を
 * 任意で受ける。呼び出し側は `id3TagEnd(head)` でオフセットを得て、head に収まらないときだけ
 * そこから `AFTER_ID3_BYTES` バイトを追加で読めばよい。
 */

import { CLIP_MAGIC } from '../../clip/clipChunks';

/** 先頭から読む長さの目安。ftyp / EBML ヘッダ / MPEG フレームはこの範囲に収まる */
export const HEAD_BYTES = 4096;
/** ID3 タグ終端から追加で読む長さ（`fLaC` を見分けるだけなので 4 で足りる） */
export const AFTER_ID3_BYTES = 4;

function ascii(buf: Buffer, start: number, end: number): string {
  return buf.toString('latin1', start, end);
}

/**
 * 先頭が ID3v2 タグなら、タグ終端（= 続きの先頭）のオフセットを返す。ID3 でなければ null。
 * 長さは syncsafe integer（各バイト下位 7 ビット）。フッタ有りフラグなら 10 バイト足す。
 */
export function id3TagEnd(head: Buffer): number | null {
  if (head.length < 10 || ascii(head, 0, 3) !== 'ID3') return null;
  const sizeBytes = [head[6], head[7], head[8], head[9]];
  if (sizeBytes.some((b) => b & 0x80)) return null;
  const size = (sizeBytes[0] << 21) | (sizeBytes[1] << 14) | (sizeBytes[2] << 7) | sizeBytes[3];
  const footer = head[5] & 0x10 ? 10 : 0;
  return 10 + size + footer;
}

/** MPEG audio のフレーム同期（11 ビットの 1・layer 00 でない・予約値でない）か */
function isMpegFrameSync(buf: Buffer, offset: number): boolean {
  if (buf.length < offset + 3) return false;
  const b1 = buf[offset + 1];
  const b2 = buf[offset + 2];
  if (buf[offset] !== 0xff || (b1 & 0xe0) !== 0xe0) return false;
  if (((b1 >> 3) & 3) === 1) return false; // version 予約
  if (((b1 >> 1) & 3) === 0) return false; // layer 00（ADTS の AAC 等はここで除く）
  if (b2 >> 4 === 0x0f) return false; // bitrate index 不正
  if (((b2 >> 2) & 3) === 3) return false; // sample rate index 不正
  return true;
}

function isRiffWave(head: Buffer): boolean {
  if (head.length < 12) return false;
  const tag = ascii(head, 0, 4);
  return (tag === 'RIFF' || tag === 'RF64' || tag === 'BW64') && ascii(head, 8, 12) === 'WAVE';
}

function hasFtyp(head: Buffer): boolean {
  return head.length >= 12 && ascii(head, 4, 8) === 'ftyp';
}

/** @param afterId3 ID3 タグ終端から読んだバイト列（head に収まらない時だけ要る） */
export function sniffAudioFormat(head: Buffer, afterId3?: Buffer): string | null {
  const id3End = id3TagEnd(head);
  if (id3End !== null) {
    const rest = id3End + 4 <= head.length ? head.subarray(id3End) : afterId3;
    if (rest && rest.length >= 4 && ascii(rest, 0, 4) === 'fLaC') return 'flac';
    return 'mp3';
  }
  if (isMpegFrameSync(head, 0)) return 'mp3';
  if (isRiffWave(head)) return 'wav';
  if (head.length >= 4 && ascii(head, 0, 4) === 'fLaC') return 'flac';
  if (hasFtyp(head)) return 'm4a';
  if (head.length >= 4 && ascii(head, 0, 4) === 'OggS') return 'ogg';
  return null;
}

/** EBML 可変長整数を読む。stripMarker=true なら長さ用（マーカービットを落とす） */
function readVint(
  buf: Buffer,
  pos: number,
  stripMarker: boolean
): { value: number; len: number } | null {
  if (pos >= buf.length) return null;
  const first = buf[pos];
  let len = 1;
  while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8 || pos + len > buf.length) return null;
  let value = stripMarker ? first & (0xff >> len) : first;
  for (let i = 1; i < len; i++) value = value * 256 + buf[pos + i];
  return { value, len };
}

/** EBML ヘッダ内の DocType（要素 ID 42 82）を読む */
function readDocType(head: Buffer): string | null {
  if (head.length < 4 || head.readUInt32BE(0) !== 0x1a45dfa3) return null;
  const size = readVint(head, 4, true);
  if (!size) return null;
  let pos = 4 + size.len;
  const end = Math.min(pos + size.value, head.length);
  while (pos < end) {
    const id = readVint(head, pos, false);
    if (!id) return null;
    const len = readVint(head, pos + id.len, true);
    if (!len) return null;
    const dataStart = pos + id.len + len.len;
    if (id.value === 0x4282) {
      if (dataStart + len.value > head.length) return null;
      return ascii(head, dataStart, dataStart + len.value);
    }
    pos = dataStart + len.value;
  }
  return null;
}

export function sniffVideoFormat(head: Buffer): string | null {
  if (hasFtyp(head)) {
    const brand = ascii(head, 8, 12);
    if (brand === 'qt  ') return 'mov';
    if (brand === 'M4V ') return 'm4v';
    return 'mp4';
  }
  const docType = readDocType(head);
  if (docType === 'webm') return 'webm';
  if (docType === 'matroska') return 'mkv';
  return null;
}

/**
 * PSD / CLIP を先頭バイトで判定する（images 束用）。
 * PSD = `8BPS` + 版（offset 4 の big-endian uint16）が 1。版 2 の PSB は受けない（null）。
 * CLIP = 先頭 8 バイトが `CSFCHUNK`。描画できるかまでは見ない。
 */
export function sniffLayeredImageFormat(head: Buffer): 'psd' | 'clip' | null {
  if (head.length >= 8 && head.subarray(0, 8).equals(CLIP_MAGIC)) return 'clip';
  if (head.length >= 6 && ascii(head, 0, 4) === '8BPS' && head.readUInt16BE(4) === 1) return 'psd';
  return null;
}
