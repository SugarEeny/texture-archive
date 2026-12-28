import { describe, it, expect } from 'vitest';
import {
  buildQueueFromPlaylist,
  buildQueueFromTracks,
  toPlaylistItems,
  MAX_QUEUE_TRACKS
} from './playQueueBuild';
import { MAX_QUEUE_TRACKS as SERVER_LIMIT } from '../types/playlist';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import type { PlaylistItemDto, PlayQueueTrackDto } from '../types/playlist';
import type { Content } from '../types/ui';

function item(over: Partial<PlaylistItemDto> = {}): PlaylistItemDto {
  return { id: 1, contentId: 7, fileIndex: 0, fileName: '01.mp3', position: 0, ...over };
}

type ContentOverrides = Parameters<typeof createMockPurchaseContent>[0];

function content(over: ContentOverrides = {}): Content {
  return createMockPurchaseContent({
    id: 7,
    title: 'アルバム',
    type: 'audio',
    thumbnailUrl: '/thumb/7.jpg',
    updatedAt: '2026-08-30T00:00:00.000Z',
    files: [
      { fileIndex: 0, fileName: '01.mp3', length: 1000, trackTitle: '一曲目' },
      { fileIndex: 1, fileName: '02.mp3', length: 2000 }
    ],
    ...over
  });
}

describe('上限の共有', () => {
  // サーバの展開 API とフロントの組み立てが別の値を持つと、片方だけ変えても誰も気づけない
  it('サーバと同じ定数を使っている', () => {
    expect(MAX_QUEUE_TRACKS).toBe(SERVER_LIMIT);
    expect(MAX_QUEUE_TRACKS).toBe(500);
  });
});

describe('buildQueueFromPlaylist: 元の名前（originalName）', () => {
  it('作品側の元の名前を運び、引き直しの鍵（fileName）は保存名のまま', () => {
    const c = content({
      files: [{ fileIndex: 0, fileName: '0001.mp3', originalName: '夜明け.mp3', length: 1000 }]
    });
    const { queue } = buildQueueFromPlaylist([item({ fileName: '0001.mp3' })], [c]);
    expect(queue[0]).toMatchObject({ fileName: '0001.mp3', originalName: '夜明け.mp3' });
  });

  it('元の名前で引き直しはしない（保存名の鍵だけが一致の根拠）', () => {
    const c = content({
      files: [
        { fileIndex: 0, fileName: '0001.mp3', originalName: 'b.mp3', length: 1000 },
        { fileIndex: 1, fileName: '0002.mp3', originalName: 'a.mp3', length: 1000 }
      ]
    });
    // 保存時の fileIndex=0 / fileName='0002.mp3'。位置は変わったが、鍵は保存名で追う
    const { queue } = buildQueueFromPlaylist([item({ fileIndex: 0, fileName: '0002.mp3' })], [c]);
    expect(queue[0]).toMatchObject({ fileIndex: 1, fileName: '0002.mp3', originalName: 'a.mp3' });
  });

  it('プレイリストへ保存する形には保存名だけが入る（originalName は入らない）', () => {
    const [saved] = toPlaylistItems([
      {
        contentId: 7,
        fileIndex: 0,
        kind: 'audio',
        fileName: '0001.mp3',
        originalName: '夜明け.mp3',
        durationMs: 1,
        contentTitle: 'A',
        thumbnailUrl: null
      }
    ]);
    expect(saved).toEqual({ contentId: 7, fileIndex: 0, fileName: '0001.mp3' });
  });
});

describe('buildQueueFromPlaylist', () => {
  it('fileIndex と fileName が一致すればそのまま使う', () => {
    const { queue, missingCount } = buildQueueFromPlaylist([item()], [content()]);
    expect(missingCount).toBe(0);
    expect(queue[0]).toMatchObject({
      contentId: 7,
      fileIndex: 0,
      kind: 'audio',
      fileName: '01.mp3',
      durationMs: 1000,
      trackTitle: '一曲目',
      version: '2026-08-30T00:00:00.000Z'
    });
    expect(queue[0].missing).toBeUndefined();
  });

  /**
   * contentFiles の upsert は contentId_fileIndex をキーに fileName を update するので、
   * ディスク上のファイルが1つ増減すると同じ fileIndex が別のファイルを指す。
   * 保存時の fileName を鍵に引き直す。
   */
  it('fileIndex がずれていたら fileName で引き直す', () => {
    // 先頭に新しいファイルが入って 01.mp3 が fileIndex=1 へずれた状態
    const shifted = content({
      files: [
        { fileIndex: 0, fileName: '00-new.mp3', length: 500 },
        { fileIndex: 1, fileName: '01.mp3', length: 1000 }
      ]
    });
    const { queue, missingCount } = buildQueueFromPlaylist([item()], [shifted]);
    expect(missingCount).toBe(0);
    expect(queue[0]).toMatchObject({ fileIndex: 1, fileName: '01.mp3' });
  });

  /**
   * null は「名前が分からない」であって「同じ名前」ではない。
   * 一致とみなすと別ファイルへ誤ってスナップする。
   */
  it('fileName が null 同士でも一致とみなさない', () => {
    const c = content({
      files: [{ fileIndex: 5, fileName: null, length: 1000 }]
    });
    const { queue, missingCount } = buildQueueFromPlaylist([item({ fileName: null })], [c]);
    // fileIndex=0 は存在しないので欠番（fileIndex=5 の名無しへ寄せない）
    expect(missingCount).toBe(1);
    expect(queue[0].missing).toBe(true);
  });

  it('NFC / NFD の違いは引き直しで一致しない（保存側が NFC 正規化する前提）', () => {
    const nfd = 'バラード.mp3'.normalize('NFD');
    const nfc = 'バラード.mp3'.normalize('NFC');
    expect(nfd).not.toBe(nfc);
    const c = content({ files: [{ fileIndex: 9, fileName: nfd, length: 1000 }] });
    const { missingCount } = buildQueueFromPlaylist([item({ fileName: nfc })], [c]);
    expect(missingCount).toBe(1);
  });

  it('引き直しても見つからなければ欠番として残す（黙って消さない）', () => {
    const c = content({ files: [{ fileIndex: 0, fileName: '別.mp3', length: 1000 }] });
    const { queue, missingCount } = buildQueueFromPlaylist([item({ fileName: '無い.mp3' })], [c]);
    expect(queue).toHaveLength(1);
    expect(missingCount).toBe(1);
    expect(queue[0]).toMatchObject({
      contentId: 7,
      fileIndex: 0,
      missing: true,
      fileName: '無い.mp3'
    });
  });

  /**
   * サーバは閲覧者の権限で contents を解決するので、論理削除済み・視聴制限で
   * 落ちた作品は contents に居ない。その結果をそのまま尊重して欠番にする。
   */
  it('contents に居ない作品は欠番になる', () => {
    const { queue, missingCount } = buildQueueFromPlaylist([item({ contentId: 999 })], [content()]);
    expect(missingCount).toBe(1);
    expect(queue[0].missing).toBe(true);
    expect(queue[0].contentTitle).toBe('');
  });

  it('items の順を保つ（position で並べ直したりしない）', () => {
    const items = [item({ id: 1, fileIndex: 1 }), item({ id: 2, fileIndex: 0 })];
    items[0].fileName = '02.mp3';
    items[1].fileName = '01.mp3';
    const { queue } = buildQueueFromPlaylist(items, [content()]);
    expect(queue.map((q) => q.fileIndex)).toEqual([1, 0]);
  });

  it('上限で打ち切り truncated を立てる', () => {
    const items = Array.from({ length: 5 }, (_, i) => item({ id: i, fileIndex: i % 2 }));
    const { queue, truncated } = buildQueueFromPlaylist(items, [content()], 3);
    expect(queue).toHaveLength(3);
    expect(truncated).toBe(true);
  });

  it('動画作品なら kind=video', () => {
    const v = content({ type: 'video' });
    expect(buildQueueFromPlaylist([item()], [v]).queue[0].kind).toBe('video');
  });

  it('空の items は空のキュー', () => {
    expect(buildQueueFromPlaylist([], [content()])).toEqual({
      queue: [],
      truncated: false,
      missingCount: 0
    });
  });
});

describe('buildQueueFromTracks', () => {
  // サーバが解決済みなので引き直しは要らず、形を写すだけ
  it('展開結果をそのままキューアイテムにする', () => {
    const track: PlayQueueTrackDto = {
      contentId: 3,
      fileIndex: 2,
      fileName: '03.mp3',
      kind: 'audio',
      durationMs: 5000,
      contentTitle: 'アルバムB',
      thumbnailUrl: null,
      version: 'v1',
      trackTitle: '曲',
      trackArtist: '人',
      albumName: 'アルバムB',
      originalName: '元の曲名.mp3'
    };
    expect(buildQueueFromTracks([track])[0]).toEqual({
      contentId: 3,
      fileIndex: 2,
      kind: 'audio',
      fileName: '03.mp3',
      durationMs: 5000,
      contentTitle: 'アルバムB',
      thumbnailUrl: null,
      version: 'v1',
      trackTitle: '曲',
      trackArtist: '人',
      albumName: 'アルバムB',
      originalName: '元の曲名.mp3'
    });
  });
});
