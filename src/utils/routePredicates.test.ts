import { describe, it, expect } from 'vitest';
import { isViewerPath, viewerContentId } from './routePredicates';

describe('isViewerPath', () => {
  it('ビューアルート /contents/:id/view を true と判定する', () => {
    expect(isViewerPath('/contents/123/view')).toBe(true);
  });

  it('末尾スラッシュ付き /contents/:id/view/ も true と判定する', () => {
    expect(isViewerPath('/contents/123/view/')).toBe(true);
  });

  it('コンテンツ詳細 /contents/:id は false と判定する', () => {
    expect(isViewerPath('/contents/123')).toBe(false);
  });

  it('作品追加 /contents/add/purchase は false と判定する', () => {
    expect(isViewerPath('/contents/add/purchase')).toBe(false);
  });

  it('ダッシュボード /dashboard/default は false と判定する', () => {
    expect(isViewerPath('/dashboard/default')).toBe(false);
  });

  it('read の後に余計なパスが続く場合は false と判定する', () => {
    expect(isViewerPath('/contents/123/view/extra')).toBe(false);
  });
});

describe('viewerContentId', () => {
  it('ビューアルートなら作品 id を返す', () => {
    expect(viewerContentId('/contents/123/view')).toBe(123);
    expect(viewerContentId('/contents/123/view/')).toBe(123);
  });

  // 「どの作品のビューアーに居るか」で追従遷移を決めるため、0 と null を混同できない
  it('ビューアルートでなければ null を返す', () => {
    expect(viewerContentId('/contents/123')).toBeNull();
    expect(viewerContentId('/contents')).toBeNull();
  });
});
