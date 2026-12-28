import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/api', () => ({
  api: {
    getContentPageMetas: vi.fn(),
    getMomentAnnotations: vi.fn(),
    getContentComicInfo: vi.fn(),
    getPageAttributes: vi.fn(),
    getDiffGroups: vi.fn()
  }
}));

import { api } from '../services/api';
import {
  prefetchViewerData,
  takePageMetas,
  takeMomentAnnotations,
  takeComicInfo,
  takePageAttributes,
  takeDiffGroups
} from './viewerPrefetch';

const metasResult = { metas: [] };
const annotationsResult: never[] = [];
const comicInfoResult = { comicInfo: null, reason: 'not-found' as const };
const pageAttributesResult = { attributes: [] };
const diffGroupsResult = {
  rootContentId: 1,
  status: 'none' as const,
  version: null,
  computedAt: null,
  edited: false,
  memberContentIds: [1],
  groups: []
};

describe('viewerPrefetch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getContentPageMetas).mockResolvedValue(metasResult);
    vi.mocked(api.getMomentAnnotations).mockResolvedValue(annotationsResult);
    vi.mocked(api.getContentComicInfo).mockResolvedValue(comicInfoResult);
    vi.mocked(api.getPageAttributes).mockResolvedValue(pageAttributesResult);
    vi.mocked(api.getDiffGroups).mockResolvedValue(diffGroupsResult);
    // 前テストの残存エントリを消費してクリアする
    takePageMetas(1);
    takeMomentAnnotations(1);
    takeComicInfo(1);
    takePageAttributes(1);
    takeDiffGroups(1);
  });

  it('prefetch した Promise を take で取り出せる', async () => {
    prefetchViewerData(1);
    const metas = takePageMetas(1);
    const annotations = takeMomentAnnotations(1);
    const comicInfo = takeComicInfo(1);
    const pageAttributes = takePageAttributes(1);
    const diffGroups = takeDiffGroups(1);
    expect(metas).not.toBeNull();
    expect(annotations).not.toBeNull();
    expect(comicInfo).not.toBeNull();
    expect(pageAttributes).not.toBeNull();
    expect(diffGroups).not.toBeNull();
    await expect(metas).resolves.toBe(metasResult);
    await expect(annotations).resolves.toBe(annotationsResult);
    await expect(comicInfo).resolves.toBe(comicInfoResult);
    await expect(pageAttributes).resolves.toBe(pageAttributesResult);
    await expect(diffGroups).resolves.toBe(diffGroupsResult);
  });

  it('2 回目の take は null を返す（consume-once）', () => {
    prefetchViewerData(1);
    expect(takePageMetas(1)).not.toBeNull();
    expect(takePageMetas(1)).toBeNull();
    expect(takeMomentAnnotations(1)).not.toBeNull();
    expect(takeMomentAnnotations(1)).toBeNull();
    expect(takeComicInfo(1)).not.toBeNull();
    expect(takeComicInfo(1)).toBeNull();
    expect(takePageAttributes(1)).not.toBeNull();
    expect(takePageAttributes(1)).toBeNull();
    expect(takeDiffGroups(1)).not.toBeNull();
    expect(takeDiffGroups(1)).toBeNull();
  });

  it('prefetch していない id の take は null を返す', () => {
    expect(takePageMetas(999)).toBeNull();
    expect(takeMomentAnnotations(999)).toBeNull();
    expect(takeComicInfo(999)).toBeNull();
    expect(takePageAttributes(999)).toBeNull();
    expect(takeDiffGroups(999)).toBeNull();
  });

  it('保留中の再 prefetch は API を重複呼び出ししない', () => {
    prefetchViewerData(1);
    prefetchViewerData(1);
    expect(api.getContentPageMetas).toHaveBeenCalledTimes(1);
    expect(api.getMomentAnnotations).toHaveBeenCalledTimes(1);
    expect(api.getContentComicInfo).toHaveBeenCalledTimes(1);
    expect(api.getPageAttributes).toHaveBeenCalledTimes(1);
    expect(api.getDiffGroups).toHaveBeenCalledTimes(1);
  });

  it('prefetch が reject しても unhandled rejection にならず、take は reject した Promise を返す', async () => {
    const err = new Error('取得失敗');
    vi.mocked(api.getContentPageMetas).mockRejectedValue(err);
    vi.mocked(api.getMomentAnnotations).mockRejectedValue(err);
    vi.mocked(api.getContentComicInfo).mockRejectedValue(err);
    vi.mocked(api.getPageAttributes).mockRejectedValue(err);
    vi.mocked(api.getDiffGroups).mockRejectedValue(err);
    prefetchViewerData(1);
    // マイクロタスクを消化して unhandled rejection が発生しないことを確認
    await new Promise((r) => setTimeout(r, 0));
    await expect(takePageMetas(1)).rejects.toBe(err);
    await expect(takeMomentAnnotations(1)).rejects.toBe(err);
    await expect(takeComicInfo(1)).rejects.toBe(err);
    await expect(takeDiffGroups(1)).rejects.toBe(err);
  });
});
