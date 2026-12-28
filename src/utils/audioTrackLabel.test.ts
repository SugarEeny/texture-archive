import { describe, it, expect } from 'vitest';
import { audioTrackTitle, audioTrackArtist, commonTrackArtist } from './audioTrackLabel';

describe('audioTrackTitle', () => {
  it('メタデータの曲名があればそれを返す', () => {
    const label = audioTrackTitle({
      trackTitle: '星の航路',
      fileName: '03 hoshi-no-kouro.mp3',
      fileIndex: 2
    });

    expect(label).toBe('星の航路');
  });

  it('曲名が無ければ拡張子を除いたファイル名を返す', () => {
    const label = audioTrackTitle({ fileName: '03 hoshi-no-kouro.mp3', fileIndex: 2 });

    expect(label).toBe('03 hoshi-no-kouro');
  });

  it('曲名が無ければ元の名前（拡張子なし）を保存名より優先する', () => {
    expect(
      audioTrackTitle({ originalName: '01 夜明け.mp3', fileName: '0001.mp3', fileIndex: 0 })
    ).toBe('01 夜明け');
  });

  it('曲名があれば元の名前より優先する', () => {
    expect(
      audioTrackTitle({
        trackTitle: '夜明け',
        originalName: 'track01.mp3',
        fileName: '0001.mp3',
        fileIndex: 0
      })
    ).toBe('夜明け');
  });

  it('元の名前が空なら保存名、全部無ければトラック N の順に落ちる', () => {
    expect(audioTrackTitle({ originalName: ' ', fileName: '0001.mp3', fileIndex: 0 })).toBe('0001');
    expect(audioTrackTitle({ originalName: null, fileName: null, fileIndex: 1 })).toBe(
      'トラック 2'
    );
  });

  it('曲名もファイル名も無ければ 1 始まりのトラック番号を返す', () => {
    expect(audioTrackTitle({ fileName: null, fileIndex: 2 })).toBe('トラック 3');
  });

  it('空文字や空白だけの曲名はファイル名へフォールバックする', () => {
    // タグ欄が用意されているだけで中身が空のファイルがある
    expect(audioTrackTitle({ trackTitle: '   ', fileName: 'a.mp3', fileIndex: 0 })).toBe('a');
  });
});

describe('audioTrackArtist', () => {
  it('トラックのアーティストを返す', () => {
    expect(audioTrackArtist({ trackArtist: '佐藤ひとし', fileName: 'a.mp3', fileIndex: 0 })).toBe(
      '佐藤ひとし'
    );
  });

  it('無ければ null を返す（ファイル名へは落とさない）', () => {
    expect(audioTrackArtist({ fileName: 'a.mp3', fileIndex: 0 })).toBeNull();
    expect(audioTrackArtist({ trackArtist: '  ', fileName: 'a.mp3', fileIndex: 0 })).toBeNull();
  });
});

describe('commonTrackArtist', () => {
  const track = (trackArtist?: string | null) => ({ trackArtist, fileName: null, fileIndex: 0 });

  it('全トラックが同じアーティストならそれを返す', () => {
    expect(commonTrackArtist([track('佐藤ひとし'), track('佐藤ひとし')])).toBe('佐藤ひとし');
  });

  it('アーティストが割れていれば null を返す（コンピレーション判定）', () => {
    expect(commonTrackArtist([track('佐藤ひとし'), track('鈴木みなと')])).toBeNull();
  });

  it('1件でもアーティストが無ければ null を返す', () => {
    expect(commonTrackArtist([track('佐藤ひとし'), track(null)])).toBeNull();
  });

  it('空配列は null を返す', () => {
    expect(commonTrackArtist([])).toBeNull();
  });
});
