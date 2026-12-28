import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ContentDetail } from '../../types/ui';

vi.mock('../../contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [{ id: 'author', name: '作者' }],
    platforms: [{ id: '5', name: 'サンプルストアA', type: 'purchase' as const }],
    publishers: [],
    creators: [],
    creatorsWithId: []
  })
}));

vi.mock('../../services/api', () => ({
  api: {
    getTagCategories: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([])
  }
}));

const mockContent: ContentDetail = {
  id: 1,
  title: 'テスト作品',
  score: 5,
  contentTypeId: 'manga',
  maturityRatingId: 'all',
  platformName: 'サンプルストアA',
  platformType: 'purchase',
  contentTypeName: '漫画',
  maturityRatingLabel: '全年齢',
  releaseDate: '2024-03-15T00:00:00.000Z',
  releasedAt: '2024-03-15T10:30:00.000Z',
  publisherName: 'Publisher',
  publisherId: null,
  seriesTitle: '',
  seriesId: null,
  volNumber: null,
  authorName: '',
  authorId: null,
  subscriptionPlanName: '',
  socialMediaAuthorName: null,
  socialMediaAuthorId: null,
  creatorList: [{ id: 10, name: 'Author', roleId: 'author', roleName: '作者' }],
  tags: [{ id: 1, name: 'tag1', primaryParentTitle: null, category: null }],
  label: null,
  externalId: null,
  url: null,
  thumbnailUrl: null,
  accessedAt: null,
  path: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
  files: [],
  progress: [],
  bookmarks: [],
  priceRecords: [],
  childVariants: [],
  uploadState: null,
  variantGroup: [],
  parentContent: null,
  progressPercent: null,
  isCompleted: false,
  totalPages: 0,
  relatedSeries: [],
  relations: [],
  nextWork: null
};

vi.mock('../useContentDetail', () => ({
  useContentDetail: (id: number) => ({
    content: id > 0 ? mockContent : null,
    isLoading: false,
    error: null
  })
}));

import { useEditFormBase } from './useEditFormBase';

describe('useEditFormBase', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('初期状態: title/score/contentTypeId/maturityRatingId/platformId/releaseDate は空', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});
    expect(result.current.title).toBe('');
    expect(result.current.score).toBeNull();
    expect(result.current.contentTypeId).toBe('');
    expect(result.current.maturityRatingId).toBe('');
    expect(result.current.platformId).toBe('');
    expect(result.current.releaseDate).toBe('');
  });

  it('content を渡す', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});
    expect(result.current.content).toEqual(mockContent);
  });

  it('initialized の初期値は false', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});
    expect(result.current.initialized).toBe(false);
  });

  it('initializeCommonFromContent を呼ぶと共通フィールドがセットされる', async () => {
    vi.stubEnv('TZ', 'UTC');
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});

    const masterDataRaw = { platforms: [{ id: '5', name: 'サンプルストアA' }] };
    act(() => {
      result.current.initializeCommonFromContent(mockContent, masterDataRaw);
    });

    await waitFor(() => {
      expect(result.current.title).toBe('テスト作品');
    });
    expect(result.current.score).toBe(5);
    expect(result.current.contentTypeId).toBe('manga');
    expect(result.current.maturityRatingId).toBe('all');
    expect(result.current.platformId).toBe(5);
    expect(result.current.releaseDate).toBe('2024-03-15 10:30');
  });

  it('setInitialized で initialized が true になる', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});

    act(() => {
      result.current.setInitialized(true);
    });

    expect(result.current.initialized).toBe(true);
  });

  it('masterData は isLoaded=true なら null でない', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});
    expect(result.current.masterData).not.toBeNull();
  });

  it('creatorForm と tagForm を持つ', async () => {
    const { result } = renderHook(() => useEditFormBase(1));
    await act(async () => {});
    expect(result.current.creatorForm).toBeDefined();
    expect(result.current.tagForm).toBeDefined();
  });
});
