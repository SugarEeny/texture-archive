import { describe, it, expect } from 'vitest';
import { COLLECTED_FILE_KIND_LIMITS } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import {
  COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE,
  COLLECTED_FILE_KIND_MATCHERS,
  COLLECTED_FILE_KIND_VARIANT_OPTIONS,
  collectedFileKindMatchesContentType,
  variantContentTypeFor,
  variantContentTypeForExts
} from './collectedFileKinds';

describe('COLLECTED_FILE_KIND_MATCHERS', () => {
  // COLLECTED_FILE_KIND_LIMITS（サーバの kind 定義）と同じキー集合であること。
  // Record<CollectedFileKind, ...> で型検査は落ちるが、実行時にも固定しておく
  it('kind の集合が COLLECTED_FILE_KIND_LIMITS と一致する', () => {
    expect(Object.keys(COLLECTED_FILE_KIND_MATCHERS).sort()).toEqual(
      Object.keys(COLLECTED_FILE_KIND_LIMITS).sort()
    );
  });
});

describe('collectedFileKindMatchesContentType', () => {
  it.each(['manga', 'cg', 'image'])('images は %s に置ける', (contentTypeId) => {
    expect(collectedFileKindMatchesContentType('images', contentTypeId)).toBe(true);
  });

  it.each(['novel', 'video', 'audio', 'voice', 'game', 'files'])(
    'images は %s には置けない',
    (contentTypeId) => {
      expect(collectedFileKindMatchesContentType('images', contentTypeId)).toBe(false);
    }
  );

  it('text は novel にだけ置ける', () => {
    expect(collectedFileKindMatchesContentType('text', 'novel')).toBe(true);
  });

  it.each(['manga', 'cg', 'image', 'video', 'audio', 'voice', 'game', 'files'])(
    'text は %s には置けない',
    (contentTypeId) => {
      expect(collectedFileKindMatchesContentType('text', contentTypeId)).toBe(false);
    }
  );
});

describe('audio / video / other', () => {
  it.each([
    ['audio', 'voice', true],
    ['audio', 'audio', true],
    ['audio', 'video', false],
    ['video', 'video', true],
    ['video', 'audio', false],
    ['other', 'files', true],
    ['other', 'manga', false]
  ] as const)('%s × %s => %s', (kind, contentTypeId, expected) => {
    expect(collectedFileKindMatchesContentType(kind, contentTypeId)).toBe(expected);
  });
});

describe('COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE', () => {
  it('kind の集合が COLLECTED_FILE_KIND_LIMITS と一致し、各既定値はその kind に合う', () => {
    expect(Object.keys(COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE).sort()).toEqual(
      Object.keys(COLLECTED_FILE_KIND_LIMITS).sort()
    );
    for (const [kind, contentTypeId] of Object.entries(COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE)) {
      expect(collectedFileKindMatchesContentType(kind as CollectedFileKind, contentTypeId)).toBe(
        true
      );
    }
  });

  it('画像の既定は CG集（取り込んだ後も漫画と行き来できる。ユーザー決定）', () => {
    expect(COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE.images).toBe('cg');
  });
});

describe('variantContentTypeFor', () => {
  it('本体の作品形式が束の kind に合えば本体を写す', () => {
    expect(variantContentTypeFor('images', 'manga')).toBe('manga');
    expect(variantContentTypeFor('audio', 'audio')).toBe('audio');
  });

  it('合わなければ kind の既定', () => {
    expect(variantContentTypeFor('images', 'voice')).toBe('cg');
    expect(variantContentTypeFor('audio', 'manga')).toBe('voice');
    expect(variantContentTypeFor('other', '')).toBe('files');
  });

  it('設定の値で kind の既定を差し替える（本体に合えば本体が先）', () => {
    expect(variantContentTypeFor('images', 'voice', { images: 'manga' })).toBe('manga');
    expect(variantContentTypeFor('images', 'cg', { images: 'manga' })).toBe('cg');
    expect(variantContentTypeFor('audio', 'manga', { audio: 'audio' })).toBe('audio');
  });

  it('設定の値が kind に合わなければ無視する', () => {
    expect(variantContentTypeFor('images', '', { images: 'voice' })).toBe('cg');
  });
});

describe('COLLECTED_FILE_KIND_VARIANT_OPTIONS', () => {
  it('候補は全て kind に合い、既定を含む', () => {
    for (const kind of Object.keys(COLLECTED_FILE_KIND_VARIANT_OPTIONS) as CollectedFileKind[]) {
      const options = COLLECTED_FILE_KIND_VARIANT_OPTIONS[kind];
      expect(options).toContain(COLLECTED_FILE_KIND_DEFAULT_CONTENT_TYPE[kind]);
      for (const id of options) expect(collectedFileKindMatchesContentType(kind, id)).toBe(true);
    }
  });
});

describe('variantContentTypeForExts', () => {
  it('psd / clip を含む images は manga / cg を image にする', () => {
    expect(variantContentTypeForExts('images', 'cg', ['psd'])).toBe('image');
    expect(variantContentTypeForExts('images', 'manga', ['png', 'CLIP'])).toBe('image');
  });

  it('含まない・image 指定・他の kind はそのまま', () => {
    expect(variantContentTypeForExts('images', 'cg', ['png'])).toBe('cg');
    expect(variantContentTypeForExts('images', 'image', ['psd'])).toBe('image');
    expect(variantContentTypeForExts('audio', 'voice', ['psd'])).toBe('voice');
  });
});
