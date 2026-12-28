import { describe, it, expect } from 'vitest';
import { toBookmarkCard } from './bookmarkCardMeta';
import type { ContentDetailBookmark, ContentDetailFile } from '../../types/ui';

const bookmark = (over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark => ({
  id: 1,
  fileIndex: 0,
  positionStart: 0,
  positionEnd: null,
  comment: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...over
});

const files: ContentDetailFile[] = [
  { fileIndex: 0, fileName: '0001.zip', originalName: '壁紙.zip', length: null, fileSize: null }
];

describe('toBookmarkCard: 見出しのファイル名', () => {
  it('コメントが無ければ元の名前、コメントがあればコメント', () => {
    const opts = { contentId: 1, contentTypeId: 'files', files };
    expect(toBookmarkCard(bookmark(), opts).title).toBe('壁紙.zip');
    expect(toBookmarkCard(bookmark({ comment: 'メモ' }), opts).title).toBe('メモ');
  });

  it('元の名前が無ければ保存名', () => {
    const opts = {
      contentId: 1,
      contentTypeId: 'files',
      files: [{ ...files[0], originalName: null }]
    };
    expect(toBookmarkCard(bookmark(), opts).title).toBe('0001.zip');
  });
});

describe('toBookmarkCard: 曲単体と文章', () => {
  const audioFiles: ContentDetailFile[] = [
    {
      fileIndex: 2,
      fileName: '03.mp3',
      originalName: '03 町のテーマ.mp3',
      length: 90000,
      fileSize: null
    }
  ];

  it('曲単体（kind=file）はチップをアイコンにし、その曲の頭へ飛ぶ', () => {
    const card = toBookmarkCard(bookmark({ kind: 'file', fileIndex: 2 }), {
      contentId: 9,
      contentTypeId: 'audio',
      files: audioFiles
    });
    expect(card.chipIcon).toBe(true);
    expect(card.chip).toBe('曲全体');
    expect(card.title).toBe('03 町のテーマ.mp3');
    expect(card.href).toBe('/contents/9/view?file=2&t=0&seek=1');
  });

  it('位置のブックマークはチップが文字のまま', () => {
    const card = toBookmarkCard(bookmark({ positionStart: 15000 }), {
      contentId: 9,
      contentTypeId: 'audio',
      files: audioFiles
    });
    expect(card.chipIcon).toBe(false);
    expect(card.chip).toBe('0:15');
  });

  it('文章はチップをアイコンにする（文字オフセットは人が読める数ではない）', () => {
    const card = toBookmarkCard(bookmark({ positionStart: 1234 }), {
      contentId: 9,
      contentTypeId: 'novel',
      files: []
    });
    expect(card.chipIcon).toBe(true);
    expect(card.chip).toBe('ブックマーク');
  });
});
