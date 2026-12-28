import { describe, it, expect } from 'vitest';
import { resolveActiveItem } from './cardActiveItem';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import type { CardVariantMember } from '../types/ui';

const variantMember: CardVariantMember = {
  id: 99,
  title: 'バリアントA',
  label: '特典',
  contentTypeId: 'video',
  thumbnailUrl: '/api/media/99/thumbnail',
  isMain: false,
  progressPercent: 40,
  positionPercent: 40,
  isCompleted: false,
  lastReadPosition: 400,
  lastReadFileIndex: 0,
  currentFileLength: 1000,
  fileCount: 1,
  files: []
};

describe('resolveActiveItem', () => {
  it('index=0 の場合、本体(product)由来のフィールドを返す', () => {
    const product = createMockPurchaseContent({
      id: 1,
      title: '本体',
      type: 'manga',
      thumbnailUrl: '/api/media/1/thumbnail',
      progressPercent: 10,
      positionPercent: 10,
      isCompleted: false,
      lastReadPosition: 5,
      lastReadFileIndex: 0,
      currentFileLength: 100,
      fileCount: 1,
      files: [],
      variantGroup: [
        {
          id: 1,
          title: '本体',
          label: null,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          isMain: true,
          progressPercent: 10,
          positionPercent: 10,
          isCompleted: false,
          lastReadPosition: 5,
          lastReadFileIndex: 0,
          currentFileLength: 100,
          fileCount: 1,
          files: []
        },
        variantMember
      ]
    });

    const active = resolveActiveItem(product, 0);
    expect(active.id).toBe(1);
    expect(active.contentTypeId).toBe('manga');
    expect(active.progressPercent).toBe(10);
    expect(active.lastReadPosition).toBe(5);
  });

  it('index>0 の場合、variantGroup[index] 由来のフィールドを返す（product側は無視）', () => {
    const product = createMockPurchaseContent({
      id: 1,
      title: '本体',
      type: 'manga',
      progressPercent: 10,
      lastReadPosition: 5,
      variantGroup: [
        {
          id: 1,
          title: '本体',
          label: null,
          contentTypeId: 'manga',
          thumbnailUrl: null,
          isMain: true,
          progressPercent: 10,
          positionPercent: 10,
          isCompleted: false,
          lastReadPosition: 5,
          lastReadFileIndex: 0,
          currentFileLength: 100,
          fileCount: 1,
          files: []
        },
        variantMember
      ]
    });

    const active = resolveActiveItem(product, 1);
    expect(active.id).toBe(99);
    expect(active.contentTypeId).toBe('video');
    expect(active.progressPercent).toBe(40);
    expect(active.lastReadPosition).toBe(400);
    expect(active.thumbnailUrl).toBe('/api/media/99/thumbnail');
  });

  it('複数ファイル動画バリアントの files をそのまま返す', () => {
    const memberWithFiles: CardVariantMember = {
      ...variantMember,
      files: [
        { fileIndex: 0, fileName: 'a.mp4', length: 60000, position: 30000, isFinished: false },
        { fileIndex: 1, fileName: 'b.mp4', length: 90000, position: null, isFinished: false }
      ]
    };
    const product = createMockPurchaseContent({
      variantGroup: [
        {
          id: 1,
          title: '本体',
          label: null,
          contentTypeId: 'manga',
          thumbnailUrl: null,
          isMain: true,
          progressPercent: null,
          positionPercent: null,
          isCompleted: false,
          lastReadPosition: null,
          lastReadFileIndex: null,
          currentFileLength: null,
          fileCount: 0,
          files: []
        },
        memberWithFiles
      ]
    });

    const active = resolveActiveItem(product, 1);
    expect(active.files).toHaveLength(2);
    expect(active.files[0].fileName).toBe('a.mp4');
  });

  it('音声のトラックメタデータを落とさずに引き継ぐ（キュー追加で曲名が必要）', () => {
    const product = createMockPurchaseContent({
      type: 'audio',
      files: [
        {
          fileIndex: 0,
          fileName: '01.mp3',
          length: 180000,
          position: null,
          isFinished: false,
          trackTitle: '星の航路',
          trackArtist: '佐藤ひとし'
        }
      ]
    });

    const active = resolveActiveItem(product, product.id);
    expect(active.files[0]).toMatchObject({
      trackTitle: '星の航路',
      trackArtist: '佐藤ひとし'
    });
  });

  it('元の名前（originalName）を落とさず引き継ぎ、fileName は保存名のまま', () => {
    const product = createMockPurchaseContent({
      type: 'audio',
      files: [
        {
          fileIndex: 0,
          fileName: '0001.mp3',
          originalName: '夜明け.mp3',
          length: 1,
          position: null,
          isFinished: false
        }
      ]
    });
    const active = resolveActiveItem(product, product.id);
    expect(active.files[0]).toMatchObject({ fileName: '0001.mp3', originalName: '夜明け.mp3' });
  });
});
