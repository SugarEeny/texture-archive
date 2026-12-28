import { describe, it, expect } from 'vitest';
import {
  BANNER_ACCEPT_ATTR,
  BANNER_ACCEPT_TYPES,
  BANNER_MAX_BYTES,
  creatorCoverUrl,
  subscriptionPlanBannerUrl,
  validateBannerFile
} from './bannerImage';

describe('validateBannerFile', () => {
  it.each([
    ['png', 'image/png', 'a.png'],
    ['webp', 'image/webp', 'a.webp'],
    ['jpeg', 'image/jpeg', 'a.jpg'],
    ['gif', 'image/gif', 'a.gif']
  ])('%s は受け付ける', (_label, type, name) => {
    expect(validateBannerFile({ type, name, size: 1024 })).toBeNull();
  });

  it('SVG は専用の文言で断る（スクリプトを含み得るため受け付けない）', () => {
    expect(validateBannerFile({ type: 'image/svg+xml', name: 'a.svg', size: 10 })).toBe(
      'SVG は使えません（png / webp / jpeg / gif）'
    );
  });

  it('heic など対応していない形式は汎用の文言で断る', () => {
    expect(validateBannerFile({ type: 'image/heic', name: 'a.heic', size: 10 })).toBe(
      '対応していない画像形式です（png / webp / jpeg / gif）'
    );
  });

  it('画像でない MIME は断る', () => {
    expect(validateBannerFile({ type: 'application/pdf', name: 'a.png', size: 10 })).toBe(
      '対応していない画像形式です（png / webp / jpeg / gif）'
    );
  });

  describe('MIME が空のときは拡張子で判定する', () => {
    it.each(['a.png', 'a.webp', 'a.jpg', 'a.jpeg', 'a.gif', 'A.PNG', 'a.b.JPEG'])(
      '%s は受け付ける',
      (name) => {
        expect(validateBannerFile({ type: '', name, size: 10 })).toBeNull();
      }
    );

    it('.svg は SVG の文言で断る', () => {
      expect(validateBannerFile({ type: '', name: 'a.SVG', size: 10 })).toBe(
        'SVG は使えません（png / webp / jpeg / gif）'
      );
    });

    it('.heic や拡張子なしは汎用の文言で断る', () => {
      const unsupported = '対応していない画像形式です（png / webp / jpeg / gif）';
      expect(validateBannerFile({ type: '', name: 'a.heic', size: 10 })).toBe(unsupported);
      expect(validateBannerFile({ type: '', name: 'banner', size: 10 })).toBe(unsupported);
    });
  });

  it('MIME があれば拡張子より MIME を信じる', () => {
    expect(validateBannerFile({ type: 'image/png', name: 'a.heic', size: 10 })).toBeNull();
  });

  it('上限ちょうど（50MB）は通り、1 バイトでも超えたら上限を示して断る', () => {
    expect(BANNER_MAX_BYTES).toBe(50 * 1024 * 1024);
    expect(validateBannerFile({ type: 'image/png', name: 'a.png', size: BANNER_MAX_BYTES })).toBe(
      null
    );
    expect(
      validateBannerFile({ type: 'image/png', name: 'a.png', size: BANNER_MAX_BYTES + 1 })
    ).toBe('ファイルが大きすぎます（上限 50MB）');
  });

  it('形式の誤りはサイズより先に伝える', () => {
    expect(
      validateBannerFile({ type: 'image/svg+xml', name: 'a.svg', size: BANNER_MAX_BYTES + 1 })
    ).toBe('SVG は使えません（png / webp / jpeg / gif）');
  });
});

describe('BANNER_ACCEPT_*', () => {
  it('accept 属性へそのまま渡せるカンマ区切りの MIME 文字列がある', () => {
    expect(BANNER_ACCEPT_TYPES).toEqual(['image/png', 'image/webp', 'image/jpeg', 'image/gif']);
    expect(BANNER_ACCEPT_ATTR).toBe('image/png,image/webp,image/jpeg,image/gif');
  });
});

describe('subscriptionPlanBannerUrl', () => {
  it('bannerPath が null なら null', () => {
    expect(subscriptionPlanBannerUrl({ id: 3, bannerPath: null })).toBeNull();
  });

  it('?v= にファイル名（ハッシュ入り）を付ける', () => {
    expect(
      subscriptionPlanBannerUrl({
        id: 3,
        bannerPath: 'subscription-plans/3/banner-0123456789ab.png'
      })
    ).toBe('/api/media/subscription-plans/3/banner?v=banner-0123456789ab.png');
  });

  it('差し替えで bannerPath が変われば URL も変わる（ブラウザのキャッシュを掴まない）', () => {
    const before = subscriptionPlanBannerUrl({
      id: 3,
      bannerPath: 'subscription-plans/3/banner-aaaaaaaaaaaa.png'
    });
    const after = subscriptionPlanBannerUrl({
      id: 3,
      bannerPath: 'subscription-plans/3/banner-bbbbbbbbbbbb.webp'
    });
    expect(before).not.toBe(after);
  });

  it('ファイル名は encodeURIComponent する', () => {
    expect(
      subscriptionPlanBannerUrl({ id: 1, bannerPath: 'subscription-plans/1/ba nner&x.png' })
    ).toBe(`/api/media/subscription-plans/1/banner?v=${encodeURIComponent('ba nner&x.png')}`);
  });

  it('区切り文字を含まない bannerPath でもそのまま v に使う', () => {
    expect(subscriptionPlanBannerUrl({ id: 2, bannerPath: 'banner-x.png' })).toBe(
      '/api/media/subscription-plans/2/banner?v=banner-x.png'
    );
  });
});

describe('creatorCoverUrl', () => {
  it('coverPath が null なら null', () => {
    expect(creatorCoverUrl({ id: 3, coverPath: null })).toBeNull();
  });

  it('?v= にファイル名を付ける', () => {
    expect(creatorCoverUrl({ id: 3, coverPath: 'creators/3/cover-0123456789ab.png' })).toBe(
      '/api/media/creators/3/cover?v=cover-0123456789ab.png'
    );
  });

  it('差し替えで coverPath が変われば URL も変わる', () => {
    const a = creatorCoverUrl({ id: 3, coverPath: 'creators/3/cover-aaaaaaaaaaaa.png' });
    const b = creatorCoverUrl({ id: 3, coverPath: 'creators/3/cover-bbbbbbbbbbbb.webp' });
    expect(a).not.toBe(b);
  });

  it('ファイル名は encodeURIComponent する', () => {
    expect(creatorCoverUrl({ id: 1, coverPath: 'creators/1/co ver&x.png' })).toBe(
      `/api/media/creators/1/cover?v=${encodeURIComponent('co ver&x.png')}`
    );
  });
});
