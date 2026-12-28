// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { toCardVariantMember } from './variantGroup';

/** 音声以外の files が持つトラックメタデータ（常に null） */
const noTags = { trackTitle: null, trackArtist: null, originalName: null };

describe('toCardVariantMember', () => {
  it('進捗なしのバリアント row から toMember 相当の基本フィールド + 進捗フィールドを持つメンバーを生成する', () => {
    const row = {
      id: 2,
      title: 'Variant B',
      label: '特典',
      contentTypeId: 'manga',
      thumbnailPath: 'variant/2/thumbnail.webp',
      maturityRatingId: null,
      contentFiles: [{ fileIndex: 0, fileName: 'a.cbz', length: 100 }],
      contentProgress: []
    };
    const result = toCardVariantMember(row, false);
    expect(result).toMatchObject({
      id: 2,
      title: 'Variant B',
      label: '特典',
      contentTypeId: 'manga',
      thumbnailUrl: '/api/media/2/thumbnail',
      isMain: false,
      lastReadPosition: null,
      lastReadFileIndex: null,
      fileCount: 1
    });
  });

  it('複数ファイル動画バリアントは files に per-file 進捗を含む', () => {
    const row = {
      id: 3,
      title: 'Variant C',
      label: null,
      contentTypeId: 'video',
      thumbnailPath: null,
      maturityRatingId: null,
      contentFiles: [
        { fileIndex: 0, fileName: 'a.mp4', length: 60000 },
        { fileIndex: 1, fileName: 'b.mp4', length: 90000 }
      ],
      contentProgress: [{ fileIndex: 0, position: 30000, isFinished: false }]
    };
    const result = toCardVariantMember(row, true);
    expect(result.isMain).toBe(true);
    expect(result.files).toEqual([
      {
        fileIndex: 0,
        fileName: 'a.mp4',
        length: 60000,
        position: 30000,
        isFinished: false,
        ...noTags
      },
      {
        fileIndex: 1,
        fileName: 'b.mp4',
        length: 90000,
        position: null,
        isFinished: false,
        ...noTags
      }
    ]);
    expect(result.lastReadFileIndex).toBe(0);
    expect(result.lastReadPosition).toBe(30000);
  });

  it('進捗ありの manga バリアントは progressPercent/positionPercent を計算する', () => {
    const row = {
      id: 4,
      title: 'Variant D',
      label: null,
      contentTypeId: 'manga',
      thumbnailPath: null,
      maturityRatingId: null,
      contentFiles: [{ fileIndex: 0, fileName: 'a.cbz', length: 120 }],
      contentProgress: [{ fileIndex: 0, position: 60, isFinished: false }]
    };
    const result = toCardVariantMember(row, false);
    expect(result.progressPercent).toBe(50);
    expect(result.positionPercent).toBe(50);
    expect(result.isCompleted).toBe(false);
  });
});
