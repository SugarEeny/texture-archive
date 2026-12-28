// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { computeCardProgress } from './cardProgress';

describe('computeCardProgress', () => {
  it('contentProgress が無い場合 lastReadPosition/lastReadFileIndex は null', () => {
    const result = computeCardProgress([], [], 'manga');
    expect(result.lastReadPosition).toBeNull();
    expect(result.lastReadFileIndex).toBeNull();
  });

  it('複数 progress がある場合 max(fileIndex) の position を lastReadPosition として返す', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: 'a.cbz', length: 100 },
        { fileIndex: 2, fileName: 'c.cbz', length: 100 }
      ],
      [
        { fileIndex: 0, position: 100, isFinished: true },
        { fileIndex: 2, position: 30, isFinished: false }
      ],
      'manga'
    );
    expect(result.lastReadPosition).toBe(30);
    expect(result.lastReadFileIndex).toBe(2);
  });

  it('currentFileLength は lastReadFileIndex に対応する contentFile の length を返す', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: 'a.cbz', length: 200 },
        { fileIndex: 1, fileName: 'b.cbz', length: 150 }
      ],
      [{ fileIndex: 1, position: 50, isFinished: false }],
      'manga'
    );
    expect(result.currentFileLength).toBe(150);
  });

  it('単一ファイル・進捗なしでも currentFileLength は contentFiles[0].length を返す（動画長補完）', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: 'video.mp4', length: 60000 }],
      [],
      'video'
    );
    expect(result.currentFileLength).toBe(60000);
  });

  it('複数ファイル・進捗なしなら currentFileLength は null', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
        { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
      ],
      [],
      'video'
    );
    expect(result.currentFileLength).toBeNull();
  });

  it('複数ファイル動画は files に fileIndex/fileName/length/position/isFinished の配列を返す', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
        { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
      ],
      [{ fileIndex: 0, position: 30000, isFinished: false }],
      'video'
    );
    const common = { trackTitle: null, trackArtist: null, originalName: null };
    expect(result.files).toEqual([
      {
        fileIndex: 0,
        fileName: 'a.mp4',
        length: 60000,
        position: 30000,
        isFinished: false,
        ...common
      },
      {
        fileIndex: 1,
        fileName: 'b.mp4',
        length: 90000,
        position: null,
        isFinished: false,
        ...common
      }
    ]);
  });

  it('単一ファイル動画は files を返さない（空配列）', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: 'v.mp4', length: 60000 }],
      [],
      'video'
    );
    expect(result.files).toEqual([]);
  });

  it('audio は単一ファイルでも files を返す（キュー追加にトラック情報が必要）', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: '01 track.mp3', length: 180000 }],
      [],
      'audio'
    );
    expect(result.files).toEqual([
      {
        fileIndex: 0,
        fileName: '01 track.mp3',
        length: 180000,
        position: null,
        isFinished: false,
        trackTitle: null,
        trackArtist: null,
        originalName: null
      }
    ]);
  });

  it('音声の files に originalName を通す（無ければ null）', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: '0001.mp3', length: 1000, originalName: '元.mp3' },
        { fileIndex: 1, fileName: '0002.mp3', length: 1000 }
      ],
      [],
      'audio'
    );
    expect(result.files.map((f) => f.originalName)).toEqual(['元.mp3', null]);
  });

  it('voice は複数ファイルで files と進捗を返す', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: '01.mp3', length: 60000 },
        { fileIndex: 1, fileName: '02.mp3', length: 90000 }
      ],
      [{ fileIndex: 1, position: 45000, isFinished: false }],
      'voice'
    );
    const common = { trackTitle: null, trackArtist: null, originalName: null };
    expect(result.files).toEqual([
      {
        fileIndex: 0,
        fileName: '01.mp3',
        length: 60000,
        position: null,
        isFinished: false,
        ...common
      },
      {
        fileIndex: 1,
        fileName: '02.mp3',
        length: 90000,
        position: 45000,
        isFinished: false,
        ...common
      }
    ]);
  });

  it('audio の files に曲名とトラックのアーティストを載せる（カードのトラックリスト表示用）', () => {
    const result = computeCardProgress(
      [
        {
          fileIndex: 0,
          fileName: '01.mp3',
          length: 180000,
          trackTitle: '星の航路',
          trackArtist: '佐藤ひとし'
        }
      ],
      [],
      'audio'
    );
    expect(result.files[0]).toMatchObject({ trackTitle: '星の航路', trackArtist: '佐藤ひとし' });
  });

  it('タグの無い audio では trackTitle/trackArtist が null になる', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: '01.mp3', length: 180000 }],
      [],
      'audio'
    );
    expect(result.files[0]).toMatchObject({ trackTitle: null, trackArtist: null });
  });

  it('image 系は単一ファイルでも files を返さない', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: 'a.cbz', length: 100 }],
      [],
      'manga'
    );
    expect(result.files).toEqual([]);
  });

  it('fileCount は contentFiles の件数を返す', () => {
    const result = computeCardProgress(
      [
        { fileIndex: 0, fileName: 'a.cbz', length: 100 },
        { fileIndex: 1, fileName: 'b.cbz', length: 100 }
      ],
      [],
      'manga'
    );
    expect(result.fileCount).toBe(2);
  });

  it('progressPercent/positionPercent/isCompleted を computeProgressPercent 等と同じ結果で返す', () => {
    const result = computeCardProgress(
      [{ fileIndex: 0, fileName: 'a.cbz', length: 120 }],
      [{ fileIndex: 0, position: 60, isFinished: false }],
      'manga'
    );
    expect(result.progressPercent).toBe(50);
    expect(result.positionPercent).toBe(50);
    expect(result.isCompleted).toBe(false);
  });

  it('files が空の場合 progressPercent/positionPercent は null', () => {
    const result = computeCardProgress([], [], 'manga');
    expect(result.progressPercent).toBeNull();
    expect(result.positionPercent).toBeNull();
  });
});
