import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('./useUploadQueue', () => ({ useUploadQueue: () => ({ enqueueUpload: vi.fn() }) }));
vi.mock('./useContentsCache', () => ({ invalidateCache: vi.fn() }));

import { useEditSocialMediaPage } from './useEditSocialMediaPage';

type FormParam = Parameters<typeof useEditSocialMediaPage>[0];
type SlotsParam = Parameters<typeof useEditSocialMediaPage>[1];

// 実フック戻り値の部分集合 mock のため一箇所で cast する
const makeForm = (overrides: Record<string, unknown> = {}): FormParam =>
  ({
    content: { id: 1, thumbnailUrl: '' },
    initialValues: {},
    title: 'テスト作品',
    authorName: '著者名',
    seriesName: '',
    score: null,
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '',
    releaseDate: '',
    externalId: '',
    url: '',
    description: '',
    creators: [],
    tags: [],
    setFormErrors: vi.fn(),
    setError: vi.fn(),
    setIsSubmitting: vi.fn(),
    ...overrides
  }) as unknown as FormParam;

const makeSlots = (overrides: Record<string, unknown> = {}): SlotsParam =>
  ({
    existingSlots: [
      {
        kind: 'existing-main' as const,
        id: 'main',
        label: 'ep3',
        contentId: undefined,
        files: [],
        markedForDeletion: false
      },
      {
        kind: 'existing-variant' as const,
        id: 'variant_9',
        label: 'extra',
        contentId: 9,
        files: [],
        markedForDeletion: false
      }
    ],
    hasDeletedExistingFiles: false,
    deletedVariantIds: [],
    allNewFileSlots: [
      { id: 'main', files: [] as File[], type: 'main' as const, label: 'main', contentTypeId: '' }
    ],
    ...overrides
  }) as unknown as SlotsParam;

beforeEach(() => {
  vi.clearAllMocks();
  globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
});

describe('useEditSocialMediaPage - hasDeletedExistingFiles ガード', () => {
  it('hasDeletedExistingFiles が true でも handleOpenConfirm は確認モーダルを開く（keep マニフェストで対応）', () => {
    const form = makeForm();
    const slots = makeSlots({ hasDeletedExistingFiles: true });
    const { result } = renderHook(() => useEditSocialMediaPage(form, slots));

    act(() => result.current.handleOpenConfirm());

    expect(result.current.isConfirmOpen).toBe(true);
  });
});

describe('useEditSocialMediaPage - setThumbnailFromPage / thumbnailEntryName', () => {
  it('setThumbnailFromPage が関数として公開されている', () => {
    const { result } = renderHook(() => useEditSocialMediaPage(makeForm(), makeSlots()));
    expect(typeof result.current.setThumbnailFromPage).toBe('function');
  });

  it('setThumbnailFromPage を呼ぶと thumbnailPreview / thumbnailEntryName / thumbnailModified が更新される', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: '' } });
    const { result } = renderHook(() => useEditSocialMediaPage(form, makeSlots()));
    act(() => result.current.setThumbnailFromPage(1, '/api/contents/1/page/1?q=light', 'img1.jpg'));
    expect(result.current.thumbnailPreview).toBe('/api/contents/1/page/1?q=light');
    expect(result.current.thumbnailEntryName).toBe('img1.jpg');
    expect(result.current.thumbnailModified).toBe(true);
  });
});

describe('useEditSocialMediaPage - PUT body', () => {
  it('handleConfirmed の PUT body に label が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSocialMediaPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.label).toBe('ep3');
  });

  it('handleConfirmed の PUT body に variantLabels が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSocialMediaPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantLabels).toEqual([{ id: 9, label: 'extra' }]);
  });

  it('handleConfirmed の PUT body に variantUpdates が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSocialMediaPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantUpdates).toEqual([
      { id: 9, contentTypeId: null, maturityRatingId: null, score: null, creators: [], tags: [] }
    ]);
  });
});

describe('useEditSocialMediaPage - 作者 id の送信', () => {
  const putBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    return JSON.parse(call[1].body);
  };

  it('何も触らず保存すると初期 authorId がそのまま送られる（先着解決に化けない）', async () => {
    const form = makeForm({ authorId: 42 });
    const { result } = renderHook(() => useEditSocialMediaPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().socialMedia).toEqual({ authorName: '著者名', authorId: 42 });
  });

  it('authorId が null なら authorId キーを送らない（サーバの名前解決に任せる）', async () => {
    const form = makeForm({ authorId: null });
    const { result } = renderHook(() => useEditSocialMediaPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().socialMedia).toEqual({ authorName: '著者名' });
  });
});
