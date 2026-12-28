// @vitest-environment node
import { describe, it, expect } from 'vitest';
import path from 'path';
import { readAudioTags } from './audioTags';

// server/test/fixtures/tagged.mp3 は ffmpeg で生成した 0.3 秒の無音 mp3。
// 埋め込み値は ffprobe で確認済み: title=星の航路 / artist=佐藤ひとし /
// album=ナイトフライト / track=3/12 / disc=2/2
const fixture = (name: string) => path.join(__dirname, '../../test/fixtures', name);

describe('readAudioTags', () => {
  it('ID3 タグ入り mp3 から曲名・アーティスト・アルバム・トラック番号を読む', async () => {
    const tags = await readAudioTags(fixture('tagged.mp3'));

    expect(tags).toEqual({
      title: '星の航路',
      artist: '佐藤ひとし',
      album: 'ナイトフライト',
      trackNo: 3,
      discNo: 2
    });
  });

  it('タグの無い mp3 では全項目 null のタグを返す（null 自体は返さない）', async () => {
    // 呼び出し側はここで「解析できたがタグが無い」と「解析失敗」を区別しないが、
    // 全項目 null が返ることで表示側はファイル名フォールバックへ倒れる
    const tags = await readAudioTags(fixture('untagged.mp3'));

    expect(tags).toEqual({
      title: null,
      artist: null,
      album: null,
      trackNo: null,
      discNo: null
    });
  });

  it('音声ファイルでないものは null を返す', async () => {
    expect(await readAudioTags(fixture('test-page2.jpg'))).toBeNull();
  });

  it('存在しないファイルは null を返す', async () => {
    expect(await readAudioTags(fixture('does-not-exist.mp3'))).toBeNull();
  });
});
