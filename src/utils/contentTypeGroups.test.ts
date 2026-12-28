import { describe, it, expect } from 'vitest';
import {
  CONTENT_TYPE_GROUPS,
  UPLOADED_CONTENT_TYPE_GROUPS,
  excludeUploadLockedTypes,
  filterContentTypesByGroup,
  isImageContentType,
  isVideoContentType,
  isAudioContentType,
  isPlayableContentType,
  isTextContentType,
  isArticleContentType
} from './contentTypeGroups';

describe('CONTENT_TYPE_GROUPS', () => {
  it('manga は image グループ', () => {
    expect(CONTENT_TYPE_GROUPS['manga']).toBe('image');
  });

  it('cg は image グループ', () => {
    expect(CONTENT_TYPE_GROUPS['cg']).toBe('image');
  });

  it('image は image グループ', () => {
    expect(CONTENT_TYPE_GROUPS['image']).toBe('image');
  });

  it('voice は audio グループ', () => {
    expect(CONTENT_TYPE_GROUPS['voice']).toBe('audio');
  });

  it('audio は audio グループ', () => {
    expect(CONTENT_TYPE_GROUPS['audio']).toBe('audio');
  });

  it('video は video グループ', () => {
    expect(CONTENT_TYPE_GROUPS['video']).toBe('video');
  });

  it('game（廃止した作品形式）は表に載っていない', () => {
    expect(CONTENT_TYPE_GROUPS['game']).toBeUndefined();
  });

  it('novel は text グループ', () => {
    expect(CONTENT_TYPE_GROUPS['novel']).toBe('text');
  });

  it('files は files グループ', () => {
    expect(CONTENT_TYPE_GROUPS['files']).toBe('files');
  });

  it('article は独立した article グループ', () => {
    expect(CONTENT_TYPE_GROUPS['article']).toBe('article');
    expect(UPLOADED_CONTENT_TYPE_GROUPS['article']).toBe('article');
  });

  it('未登録 id は undefined', () => {
    expect(CONTENT_TYPE_GROUPS['unknown']).toBeUndefined();
  });
});

describe('filterContentTypesByGroup', () => {
  const types = [
    { id: 'manga', name: '漫画' },
    { id: 'cg', name: 'CG集' },
    { id: 'image', name: '画像' },
    { id: 'voice', name: '音声作品' },
    { id: 'audio', name: 'オーディオ' },
    { id: 'video', name: '動画' }
  ];
  const ids = (list: { id: string }[]) => list.map((t) => t.id);

  it('アップロード前は image グループ全体を返す', () => {
    expect(ids(filterContentTypesByGroup(types, 'manga', false))).toEqual(['manga', 'cg', 'image']);
  });

  // cbz(container) ↔ 個別画像(loose) はレイアウトが変わるため、
  // アップロード済みでは image を切り離す
  it('アップロード済みの manga は image を除いた漫画・CG集だけを返す', () => {
    expect(ids(filterContentTypesByGroup(types, 'manga', true))).toEqual(['manga', 'cg']);
  });

  it('アップロード済みの image は image だけを返す', () => {
    expect(ids(filterContentTypesByGroup(types, 'image', true))).toEqual(['image']);
  });

  it('アップロード済みでも voice は audio グループ全体を返す', () => {
    expect(ids(filterContentTypesByGroup(types, 'voice', true))).toEqual(['voice', 'audio']);
  });

  it('グループ表に無い作品形式は絞り込まず全件返す', () => {
    expect(ids(filterContentTypesByGroup(types, 'unknown', true))).toEqual(ids(types));
  });

  it('作品形式が未選択なら絞り込まず全件返す', () => {
    expect(ids(filterContentTypesByGroup(types, '', true))).toEqual(ids(types));
  });
});

describe('article の絞り込み', () => {
  const types = ['article', 'novel', 'manga', 'files'].map((id) => ({ id }));
  const ids = (list: { id: string }[]) => list.map((t) => t.id);

  it.each([true, false])('article は article だけ（isUploaded=%s）', (uploaded) => {
    expect(ids(filterContentTypesByGroup(types, 'article', uploaded))).toEqual(['article']);
  });

  it.each([true, false])('他形式の候補に article は出ない（isUploaded=%s）', (uploaded) => {
    expect(ids(filterContentTypesByGroup(types, 'novel', uploaded))).toEqual(['novel']);
    expect(ids(filterContentTypesByGroup(types, 'files', uploaded))).toEqual(['files']);
  });
});

describe('isArticleContentType', () => {
  it('article は true を返す', () => {
    expect(isArticleContentType('article')).toBe(true);
  });

  it.each(['manga', 'novel', 'video', 'files', 'unknown'])('%s は false を返す', (typeId) => {
    expect(isArticleContentType(typeId)).toBe(false);
  });

  it('undefined は false を返す', () => {
    expect(isArticleContentType(undefined)).toBe(false);
  });
});

describe('excludeUploadLockedTypes', () => {
  const ids = (list: { id: string }[]) => list.map((t) => t.id);
  const t = (...list: string[]) => list.map((id) => ({ id }));

  it('manga から image だけを除き cg は残す', () => {
    expect(ids(excludeUploadLockedTypes(t('manga', 'cg', 'image'), 'manga'))).toEqual([
      'manga',
      'cg'
    ]);
  });

  it('image からは manga / cg を除く', () => {
    expect(ids(excludeUploadLockedTypes(t('manga', 'cg', 'image'), 'image'))).toEqual(['image']);
  });

  // 元から互換グループ跨ぎで選べない組み合わせには手を出さない
  // （サーバーの既存ルールが別途 400 で拒否する領分）
  it('別グループの候補はそのまま残す', () => {
    expect(ids(excludeUploadLockedTypes(t('video', 'files'), 'manga'))).toEqual(['video', 'files']);
  });

  it('voice は audio を残す', () => {
    expect(ids(excludeUploadLockedTypes(t('voice', 'audio'), 'voice'))).toEqual(['voice', 'audio']);
  });

  it('グループ表に無い作品形式なら何も除かない', () => {
    expect(ids(excludeUploadLockedTypes(t('manga', 'image'), 'unknown'))).toEqual([
      'manga',
      'image'
    ]);
  });
});

describe('isImageContentType', () => {
  it.each(['manga', 'cg', 'image'])('%s は true を返す', (typeId) => {
    expect(isImageContentType(typeId)).toBe(true);
  });

  it.each(['video', 'audio', 'novel', 'game', 'files', 'voice'])('%s は false を返す', (typeId) => {
    expect(isImageContentType(typeId)).toBe(false);
  });

  it('undefined は false を返す', () => {
    expect(isImageContentType(undefined)).toBe(false);
  });
});

describe('isVideoContentType', () => {
  it('video は true を返す', () => {
    expect(isVideoContentType('video')).toBe(true);
  });

  it.each(['manga', 'cg', 'image', 'audio', 'novel', 'game'])('%s は false を返す', (typeId) => {
    expect(isVideoContentType(typeId)).toBe(false);
  });

  it('undefined は false を返す', () => {
    expect(isVideoContentType(undefined)).toBe(false);
  });
});

describe('isTextContentType', () => {
  it('novel は true を返す', () => {
    expect(isTextContentType('novel')).toBe(true);
  });

  it.each(['manga', 'cg', 'image', 'video', 'audio', 'voice', 'game', 'files'])(
    '%s は false を返す',
    (typeId) => {
      expect(isTextContentType(typeId)).toBe(false);
    }
  );

  it('undefined は false を返す', () => {
    expect(isTextContentType(undefined)).toBe(false);
  });
});

/**
 * 再生キューとプレイリストの入口はこの1つで判定する。呼び出し側ごとに書くと
 * 装置を足したときに片方だけ増えて食い違う（実際に起きた）。
 */
describe('isPlayableContentType', () => {
  it.each(['audio', 'voice', 'video'])('%s は true を返す', (typeId) => {
    expect(isPlayableContentType(typeId)).toBe(true);
  });

  it.each(['manga', 'cg', 'image', 'novel', 'game'])('%s は false を返す', (typeId) => {
    expect(isPlayableContentType(typeId)).toBe(false);
  });

  it('undefined は false を返す', () => {
    expect(isPlayableContentType(undefined)).toBe(false);
  });
});

describe('isAudioContentType', () => {
  it.each(['audio', 'voice'])('%s は true を返す', (typeId) => {
    expect(isAudioContentType(typeId)).toBe(true);
  });

  it.each(['manga', 'cg', 'image', 'video', 'novel', 'game'])('%s は false を返す', (typeId) => {
    expect(isAudioContentType(typeId)).toBe(false);
  });

  it('undefined は false を返す', () => {
    expect(isAudioContentType(undefined)).toBe(false);
  });
});
