import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('./useUploadQueue', () => ({ useUploadQueue: () => ({ enqueueUpload: vi.fn() }) }));
vi.mock('./useContentsCache', () => ({ invalidateCache: vi.fn() }));

const mockCreateSubscriptionPlan = vi.fn();
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      createSubscriptionPlan: (...args: unknown[]) => mockCreateSubscriptionPlan(...args)
    }
  };
});

import { useEditSubscriptionPage } from './useEditSubscriptionPage';

type FormParam = Parameters<typeof useEditSubscriptionPage>[0];
type SlotsParam = Parameters<typeof useEditSubscriptionPage>[1];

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
    planName: '',
    planId: '' as number | '',
    planTier: '' as number | '',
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
        label: 'ep2',
        contentId: undefined,
        files: [],
        markedForDeletion: false
      },
      {
        kind: 'existing-variant' as const,
        id: 'variant_7',
        label: 'bonus',
        contentId: 7,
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

describe('useEditSubscriptionPage - hasDeletedExistingFiles ガード', () => {
  it('hasDeletedExistingFiles が true でも handleOpenConfirm は確認モーダルを開く（keep マニフェストで対応）', () => {
    const form = makeForm();
    const slots = makeSlots({ hasDeletedExistingFiles: true });
    const { result } = renderHook(() => useEditSubscriptionPage(form, slots));

    act(() => result.current.handleOpenConfirm());

    expect(result.current.isConfirmOpen).toBe(true);
  });
});

describe('useEditSubscriptionPage - setThumbnailFromPage / thumbnailEntryName', () => {
  it('setThumbnailFromPage が関数として公開されている', () => {
    const { result } = renderHook(() => useEditSubscriptionPage(makeForm(), makeSlots()));
    expect(typeof result.current.setThumbnailFromPage).toBe('function');
  });

  it('setThumbnailFromPage を呼ぶと thumbnailPreview / thumbnailEntryName / thumbnailModified が更新される', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: '' } });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));
    act(() => result.current.setThumbnailFromPage(3, '/api/contents/1/page/3?q=light', 'img3.jpg'));
    expect(result.current.thumbnailPreview).toBe('/api/contents/1/page/3?q=light');
    expect(result.current.thumbnailEntryName).toBe('img3.jpg');
    expect(result.current.thumbnailModified).toBe(true);
  });
});

describe('useEditSubscriptionPage - PUT body', () => {
  it('handleConfirmed の PUT body に label が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSubscriptionPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.label).toBe('ep2');
  });

  it('handleConfirmed の PUT body に variantLabels が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSubscriptionPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantLabels).toEqual([{ id: 7, label: 'bonus' }]);
  });

  it('handleConfirmed の PUT body に variantUpdates が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditSubscriptionPage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantUpdates).toEqual([
      { id: 7, contentTypeId: null, maturityRatingId: null, score: null, creators: [], tags: [] }
    ]);
  });
});

describe('useEditSubscriptionPage - 作者 id の送信', () => {
  const putBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    return JSON.parse(call[1].body);
  };

  it('何も触らず保存すると初期 authorId がそのまま送られる（先着解決に化けない）', async () => {
    const form = makeForm({ authorId: 42 });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().subscription).toEqual({ authorName: '著者名', authorId: 42, planId: null });
  });

  it('authorId が null なら authorId キーを送らない（サーバの名前解決に任せる）', async () => {
    const form = makeForm({ authorId: null });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().subscription).toEqual({ authorName: '著者名', planId: null });
  });
});

describe('useEditSubscriptionPage - プランの付け替え', () => {
  const putBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    return JSON.parse(call[1].body);
  };

  it('候補から選んだプランを planId で送る', async () => {
    const form = makeForm({ authorId: 42, planName: 'プランB', planId: 12 });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().subscription.planId).toBe(12);
    expect(mockCreateSubscriptionPlan).not.toHaveBeenCalled();
  });

  it('プラン名を空にすると planId: null を送る（プランを外す）', async () => {
    const form = makeForm({ authorId: 42, planName: '', planId: '' });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().subscription.planId).toBeNull();
  });

  it('候補に無い名前なら先にプランを作り、その id を送る（バッジの「新規作成」を裏切らない）', async () => {
    mockCreateSubscriptionPlan.mockResolvedValue({ id: 99 });
    const form = makeForm({ authorId: 42, planName: '新プラン', planId: '', planTier: 3 });
    const { result } = renderHook(() => useEditSubscriptionPage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(mockCreateSubscriptionPlan).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 3,
      authorId: 42
    });
    expect(putBody().subscription.planId).toBe(99);
  });
});
