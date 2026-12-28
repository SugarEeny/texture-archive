// 音声ファイル1件分の埋め込みタグを読む。music-metadata は重量ライブラリのため動的 import。
// カバーアートは useAutoThumbnail 側が別途扱うのでここでは読まない（skipCovers）。

import type { RawAudioTag } from './types';

export async function extractAudioTags(file: File): Promise<RawAudioTag | null> {
  try {
    const { parseBlob } = await import('music-metadata');
    const { common } = await parseBlob(file, { skipCovers: true });
    return {
      album: common.album,
      albumartist: common.albumartist,
      artist: common.artist,
      composer: common.composer?.[0],
      genre: common.genre,
      year: common.year
    };
  } catch {
    return null;
  }
}
