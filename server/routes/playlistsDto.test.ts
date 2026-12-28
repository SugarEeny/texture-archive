// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { HttpError } from '../helpers/HttpError';
import { MAX_QUEUE_TRACKS } from '../helpers/playQueueLimits';
import {
  createPlaylistSchema,
  patchPlaylistSchema,
  playlistItemInputSchema,
  playlistItemsSchema,
  reorderPlaylistItemsSchema,
  parsePlaylistInput,
  toPlaylistDto
} from './playlistsDto';
import type { PlaylistRow } from '../helpers/playlistAccess';

/** DTO 変換と入力スキーマ（純関数のみ。DB を触らない） */

const row: PlaylistRow = {
  id: 7,
  userId: 'owner-1',
  name: '通勤用',
  icon: 'headphones',
  isShared: true,
  sortOrder: 3,
  createdAt: new Date('2026-08-30T01:00:00.000Z'),
  updatedAt: new Date('2026-08-30T02:00:00.000Z'),
  user: { username: 'jin' },
  _count: { items: 42 }
};

describe('toPlaylistDto', () => {
  it('所有者が見ると isOwner が true', () => {
    expect(toPlaylistDto(row, 'owner-1')).toMatchObject({
      id: 7,
      name: '通勤用',
      isOwner: true,
      ownerName: 'jin',
      itemCount: 42,
      sortOrder: 3
    });
  });

  // 共有された他人のプレイリストは一覧に混ざるので、編集 UI の出し分けに isOwner が要る
  it('他人が見ると isOwner が false', () => {
    expect(toPlaylistDto(row, 'someone-else').isOwner).toBe(false);
  });

  it('日時は ISO 文字列にする', () => {
    expect(toPlaylistDto(row, 'owner-1').createdAt).toBe('2026-08-30T01:00:00.000Z');
  });
});

describe('playlistItemInputSchema', () => {
  /**
   * fileName は「引き直し鍵」なので、片側だけ正規化されると
   * 見た目が同じでもバイト比較で一致しなくなる。入口の transform で必ず NFC へ倒す。
   */
  it('fileName を NFC へ正規化する', () => {
    const nfd = 'バラード.mp3'.normalize('NFD');
    const nfc = 'バラード.mp3'.normalize('NFC');
    // 前提: この2つは別の文字列である（そうでないとテストが何も検証していない）
    expect(nfd).not.toBe(nfc);

    const parsed = playlistItemInputSchema.parse({ contentId: 1, fileIndex: 0, fileName: nfd });
    expect(parsed.fileName).toBe(nfc);
  });

  it('fileName 未指定と null はどちらも null にする', () => {
    expect(playlistItemInputSchema.parse({ contentId: 1, fileIndex: 0 }).fileName).toBeNull();
    expect(
      playlistItemInputSchema.parse({ contentId: 1, fileIndex: 0, fileName: null }).fileName
    ).toBeNull();
  });

  it('fileIndex は 0 を許し負数を弾く', () => {
    expect(playlistItemInputSchema.safeParse({ contentId: 1, fileIndex: 0 }).success).toBe(true);
    expect(playlistItemInputSchema.safeParse({ contentId: 1, fileIndex: -1 }).success).toBe(false);
  });

  it('未知キーを弾く（.strict）', () => {
    expect(
      playlistItemInputSchema.safeParse({ contentId: 1, fileIndex: 0, position: 3 }).success
    ).toBe(false);
  });
});

describe('playlistItemsSchema', () => {
  const item = { contentId: 1, fileIndex: 0 };

  it(`上限 ${MAX_QUEUE_TRACKS} 件までは通す`, () => {
    const items = Array.from({ length: MAX_QUEUE_TRACKS }, () => item);
    expect(playlistItemsSchema.safeParse({ items }).success).toBe(true);
  });

  // 上限は作品数ではなくトラック数。超過分はサーバで黙って捨てず 400 にする
  it(`${MAX_QUEUE_TRACKS + 1} 件は弾く`, () => {
    const items = Array.from({ length: MAX_QUEUE_TRACKS + 1 }, () => item);
    expect(playlistItemsSchema.safeParse({ items }).success).toBe(false);
  });

  it('空配列は通す（全消しの表現）', () => {
    expect(playlistItemsSchema.safeParse({ items: [] }).success).toBe(true);
  });
});

describe('reorderPlaylistItemsSchema', () => {
  it('PlaylistItem.id の配列を受ける', () => {
    expect(reorderPlaylistItemsSchema.safeParse({ ids: [3, 1, 2] }).success).toBe(true);
  });

  it('0 以下の id を弾く', () => {
    expect(reorderPlaylistItemsSchema.safeParse({ ids: [0] }).success).toBe(false);
  });
});

describe('メタのスキーマ', () => {
  it('name は必須で 50 文字まで', () => {
    expect(createPlaylistSchema.safeParse({ name: '' }).success).toBe(false);
    expect(createPlaylistSchema.safeParse({ name: 'あ'.repeat(51) }).success).toBe(false);
    expect(createPlaylistSchema.safeParse({ name: 'あ'.repeat(50) }).success).toBe(true);
  });

  // icon は値域を狭めない（プリセットを外したときに既存レコードが invalid にならないため）
  it('icon は未知のキーでも通す', () => {
    expect(createPlaylistSchema.safeParse({ name: 'a', icon: 'not-a-preset' }).success).toBe(true);
  });

  it('patch は全項目が任意', () => {
    expect(patchPlaylistSchema.safeParse({}).success).toBe(true);
    expect(patchPlaylistSchema.safeParse({ isShared: true }).success).toBe(true);
  });

  it('作成時に isShared は受け付けない（作成直後は常に非共有）', () => {
    expect(createPlaylistSchema.safeParse({ name: 'a', isShared: true }).success).toBe(false);
  });
});

describe('parsePlaylistInput', () => {
  it('通れば値を返す', () => {
    expect(parsePlaylistInput(createPlaylistSchema, { name: 'a' }, 'NG')).toEqual({ name: 'a' });
  });

  // errorHandler が extra を spread するので、issues がクライアントまで届く
  it('落ちたら issues 付きの 400 を投げる', () => {
    const thrown = (() => {
      try {
        parsePlaylistInput(createPlaylistSchema, { name: '' }, '入力値が不正です');
        return null;
      } catch (e) {
        return e;
      }
    })();

    expect(thrown).toBeInstanceOf(HttpError);
    const err = thrown as HttpError;
    expect(err.status).toBe(400);
    expect(err.message).toBe('入力値が不正です');
    expect((err.extra?.issues as unknown[] | undefined)?.length).toBeGreaterThan(0);
  });
});
