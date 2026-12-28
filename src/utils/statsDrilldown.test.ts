import { describe, it, expect } from 'vitest';
import {
  contentTypeDrilldown,
  tagDrilldown,
  seriesDrilldown,
  trashDrilldown,
  contentDrilldown
} from './statsDrilldown';

/** 生成した URL のクエリを読みやすい形にする */
const q = (url: string) => Object.fromEntries(new URLSearchParams(url.split('?')[1] ?? ''));

describe('statsDrilldown', () => {
  it('種別からその種別の一覧へ飛ばす', () => {
    const url = contentTypeDrilldown('manga');
    expect(url.startsWith('/contents?')).toBe(true);
    expect(q(url)).toEqual({ ct: 'manga' });
  });

  it('タグからそのタグの一覧へ飛ばす', () => {
    // 統計はタグを2層フラットで数えており、filterBuilder の tag= もフラット照合なので数字が一致する
    expect(q(tagDrilldown(42))).toEqual({ tag: '42' });
  });

  it('シリーズの巻抜けからそのシリーズの一覧へ飛ばす', () => {
    // キーは series ではなく seriesId（buildScopeFilter が読むのはこちら）
    expect(q(seriesDrilldown(7))).toEqual({ seriesId: '7' });
  });

  it('ゴミ箱へ飛ばす', () => {
    expect(q(trashDrilldown())).toEqual({ trash: 'true' });
  });

  it('作品の行からは詳細ページへ飛ばす', () => {
    expect(contentDrilldown(318)).toBe('/contents/318');
  });

  it('クエリ値はエスケープする', () => {
    // 種別 id は現状すべて英数字だが、値が増えた時に壊れないようにしておく
    expect(q(contentTypeDrilldown('a b&c'))).toEqual({ ct: 'a b&c' });
  });
});
