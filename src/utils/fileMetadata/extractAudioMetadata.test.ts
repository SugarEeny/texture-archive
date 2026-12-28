import { describe, expect, it, vi } from 'vitest';
import { extractAudioMetadata, MAX_AUDIO_FILES } from './extractAudioMetadata';
import type { RawAudioTag } from './types';

const mp3 = (name: string) => new File(['dummy'], name, { type: 'audio/mpeg' });

/** ファイル名 → タグ の対応表から読み取り役を作る（実バイナリ解析の代わり） */
function readerFor(byName: Record<string, RawAudioTag | null>) {
  return vi.fn(async (file: File) => byName[file.name] ?? null);
}

describe('extractAudioMetadata', () => {
  it('全ファイルを読み、共通値を作品メタデータにする', async () => {
    const read = readerFor({
      '01.mp3': { album: '魔女の旅', albumartist: '山田太郎' },
      '02.mp3': { album: '魔女の旅', albumartist: '山田太郎' }
    });

    const result = await extractAudioMetadata([mp3('01.mp3'), mp3('02.mp3')], read);

    expect(read).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      source: 'audio',
      title: '魔女の旅',
      primaryCreator: '山田太郎'
    });
  });

  it('読み取れなかったファイルは無視して残りで判定する', async () => {
    const read = readerFor({ '01.mp3': null, '02.mp3': { album: '魔女の旅' } });

    const result = await extractAudioMetadata([mp3('01.mp3'), mp3('02.mp3')], read);

    expect(result?.title).toBe('魔女の旅');
  });

  it('上限を超えたファイルは読まず、打ち切りを申告する', async () => {
    const read = vi.fn(async () => ({ album: '長いアルバム' }));
    const files = Array.from({ length: MAX_AUDIO_FILES + 5 }, (_, i) => mp3(`${i}.mp3`));

    const result = await extractAudioMetadata(files, read);

    expect(read).toHaveBeenCalledTimes(MAX_AUDIO_FILES);
    expect(result?.truncated).toBe(true);
  });

  it('上限内なら truncated は立たない', async () => {
    const read = vi.fn(async () => ({ album: 'A' }));

    const result = await extractAudioMetadata([mp3('01.mp3')], read);

    expect(result?.truncated).toBeUndefined();
  });

  it('全ファイルからタグが取れなければ null', async () => {
    const read = vi.fn(async () => null);

    expect(await extractAudioMetadata([mp3('01.mp3')], read)).toBeNull();
  });
});
