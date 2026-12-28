// .clip（CLIP STUDIO PAINT）ファイルのチャンク構造を辿り、埋め込み SQLite（CHNKSQLi）の
// 本体だけを取り出す。ファイル全体は読まない — 見出し 16B ずつと SQLi チャンクの本体だけを読む。
//
// 構造: 先頭 `CSFCHUNK`(8B) + u64 BE ファイル全長(8B) + u64 BE 先頭チャンク位置(8B)。
// 以降 `CHNK`(4B) + 4 文字種別(4B) + u64 BE 本体長(8B) + 本体 の列（CHNKHead, CHNKSQLi, ... など）。
import * as fs from 'fs/promises';
import type { FileHandle } from 'fs/promises';
import { RenderedImageError } from '../renderedImage/renderedImageError';

export const CLIP_MAGIC = Buffer.from('CSFCHUNK', 'ascii');
const CLIP_HEADER_LENGTH = 8 + 8 + 8;
const CHUNK_HEADER_LENGTH = 4 + 4 + 8;
const CHUNK_TAG = Buffer.from('CHNK', 'ascii');
const SQLI_TYPE = 'SQLi';

/** SQLi 本体の既定上限（テストでは opts.maxBytes で上書きする） */
export const DEFAULT_MAX_SQLITE_CHUNK_BYTES = 256 * 1024 * 1024;

export interface FindClipSqliteChunkOptions {
  /** SQLi 本体の上限バイト数（既定 256MiB） */
  maxBytes?: number;
}

async function readExactly(handle: FileHandle, length: number, position: number): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  const { bytesRead } = await handle.read(buffer, 0, length, position);
  if (bytesRead < length) {
    throw new RenderedImageError('corrupt', '.clip の見出しが途中で切れています');
  }
  return buffer;
}

/**
 * .clip ファイルのチャンクを先頭から辿り、CHNKSQLi の本体（埋め込み SQLite の
 * シリアライズ済みバッファ）を返す。見出し 16B ずつと SQLi 本体だけを読み、
 * 他のチャンク本体は読まずにオフセットだけ進める。
 */
export async function findClipSqliteChunk(
  absPath: string,
  opts?: FindClipSqliteChunkOptions
): Promise<Buffer> {
  const maxBytes = opts?.maxBytes ?? DEFAULT_MAX_SQLITE_CHUNK_BYTES;

  let handle: FileHandle | undefined;
  try {
    handle = await fs.open(absPath, 'r');
    const { size: fileSize } = await handle.stat();

    const header = await readExactly(handle, CLIP_HEADER_LENGTH, 0);
    if (!header.subarray(0, 8).equals(CLIP_MAGIC)) {
      throw new RenderedImageError('corrupt', '.clip の先頭シグネチャ（CSFCHUNK）が不正です');
    }
    const firstChunkOffset = header.readBigUInt64BE(16);
    if (firstChunkOffset < BigInt(CLIP_HEADER_LENGTH) || firstChunkOffset > BigInt(fileSize)) {
      throw new RenderedImageError('corrupt', '.clip の先頭チャンク位置が不正です');
    }

    let offset = firstChunkOffset;
    const fileSizeBig = BigInt(fileSize);

    while (offset + BigInt(CHUNK_HEADER_LENGTH) <= fileSizeBig) {
      const chunkHeader = await readExactly(handle, CHUNK_HEADER_LENGTH, Number(offset));
      if (!chunkHeader.subarray(0, 4).equals(CHUNK_TAG)) {
        throw new RenderedImageError('corrupt', '.clip のチャンク見出し（CHNK）が不正です');
      }
      const type = chunkHeader.subarray(4, 8).toString('ascii');
      const bodyLength = chunkHeader.readBigUInt64BE(8);
      const bodyStart = offset + BigInt(CHUNK_HEADER_LENGTH);
      const bodyEnd = bodyStart + bodyLength;
      if (bodyEnd > fileSizeBig) {
        throw new RenderedImageError(
          'corrupt',
          '.clip のチャンク本体長がファイル末尾を越えています'
        );
      }

      if (type === SQLI_TYPE) {
        if (bodyLength > BigInt(maxBytes)) {
          throw new RenderedImageError(
            'too-large',
            '.clip の埋め込み SQLite（CHNKSQLi）が上限を超えています'
          );
        }
        return readExactly(handle, Number(bodyLength), Number(bodyStart));
      }

      offset = bodyEnd;
    }

    throw new RenderedImageError('no-preview', '.clip に CHNKSQLi チャンクが見つかりません');
  } finally {
    await handle?.close();
  }
}
