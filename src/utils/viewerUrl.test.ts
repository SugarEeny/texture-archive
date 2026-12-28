import { describe, it, expect } from 'vitest';
import { buildViewerUrl } from './viewerUrl';

describe('buildViewerUrl', () => {
  it('クエリなし: /contents/:id/view を返す', () => {
    expect(buildViewerUrl(42)).toBe('/contents/42/view');
  });

  it('page 指定: ?page=N を付与する', () => {
    expect(buildViewerUrl(42, { page: 5 })).toBe('/contents/42/view?page=5');
  });

  it('t 指定（単一ファイル動画シーク）: ?t=MS を付与する', () => {
    expect(buildViewerUrl(42, { t: 12000 })).toBe('/contents/42/view?t=12000');
  });

  it('restart 指定: ?restart=1 を付与する', () => {
    expect(buildViewerUrl(42, { restart: true })).toBe('/contents/42/view?restart=1');
  });

  it('file+t 指定（複数ファイル動画シーク）: ?file=N&t=MS を付与する', () => {
    expect(buildViewerUrl(42, { file: 1, t: 5000 })).toBe('/contents/42/view?file=1&t=5000');
  });

  it('file+restart 指定（ファイル切替）: ?file=N&restart=1 を付与する', () => {
    expect(buildViewerUrl(42, { file: 2, restart: true })).toBe(
      '/contents/42/view?file=2&restart=1'
    );
  });

  it('pos 指定（文章ビューアーの文字オフセット）: ?pos=N を付与する', () => {
    expect(buildViewerUrl(42, { pos: 1200 })).toBe('/contents/42/view?pos=1200');
  });

  it('pos=0 も付与する（先頭へのジャンプ）', () => {
    expect(buildViewerUrl(42, { pos: 0 })).toBe('/contents/42/view?pos=0');
  });

  it('opts が空オブジェクト: クエリなしで返す', () => {
    expect(buildViewerUrl(42, {})).toBe('/contents/42/view');
  });

  it('seek 指定: ?seek=1 を付与する', () => {
    expect(buildViewerUrl(42, { seek: true })).toBe('/contents/42/view?seek=1');
  });

  it('t+seek 指定（プログレスバー長押しシーク）: ?t=MS&seek=1 を付与する', () => {
    expect(buildViewerUrl(42, { t: 5000, seek: true })).toBe('/contents/42/view?t=5000&seek=1');
  });

  it('seek: false は付与しない', () => {
    expect(buildViewerUrl(42, { t: 5000, seek: false })).toBe('/contents/42/view?t=5000');
  });

  it('contentId が文字列でも動作する', () => {
    expect(buildViewerUrl('99', { page: 1 })).toBe('/contents/99/view?page=1');
  });
});
