import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));
vi.mock('./useUploadQueue', () => ({ useUploadQueue: () => ({ enqueueUpload: vi.fn() }) }));
vi.mock('./useContentsCache', () => ({ invalidateCache: vi.fn() }));

import { useEditPurchasePage } from './useEditPurchasePage';

type FormParam = Parameters<typeof useEditPurchasePage>[0];
type SlotsParam = Parameters<typeof useEditPurchasePage>[1];

// 実フック戻り値の部分集合 mock のため一箇所で cast する
const makeForm = (overrides: Record<string, unknown> = {}): FormParam => {
  const f = {
    content: { id: 1, thumbnailUrl: '' },
    initialValues: {},
    title: 'テスト作品',
    publisherName: 'PUB',
    purchaseAuthorName: '',
    purchaseAuthorId: null,
    purchaseOwnerKind: 'publisher',
    score: null,
    contentTypeId: '',
    maturityRatingId: '',
    platformId: '',
    releaseDate: '',
    externalId: '',
    url: '',
    description: '',
    seriesName: '',
    creators: [],
    tags: [],
    setFormErrors: vi.fn(),
    setError: vi.fn(),
    setIsSubmitting: vi.fn(),
    ...overrides
  } as Record<string, unknown>;
  // 持ち主は個別キーから組む（実フックは purchaseOwner を値のまとまりとして返す）
  return {
    ...f,
    purchaseOwner: {
      kind: f.purchaseOwnerKind,
      publisher: { name: f.publisherName, id: f.publisherId ?? null },
      author: { name: f.purchaseAuthorName, id: f.purchaseAuthorId }
    }
  } as unknown as FormParam;
};

const makeSlots = (overrides: Record<string, unknown> = {}): SlotsParam =>
  ({
    existingSlots: [
      {
        kind: 'existing-main' as const,
        id: 'main',
        label: 'ep1',
        contentId: undefined,
        files: [],
        markedForDeletion: false
      },
      {
        kind: 'existing-variant' as const,
        id: 'variant_5',
        label: 'dlc1',
        contentId: 5,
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

describe('useEditPurchasePage - hasDeletedExistingFiles ガード', () => {
  it('hasDeletedExistingFiles が true でも handleOpenConfirm は確認モーダルを開く（keep マニフェストで対応）', () => {
    const form = makeForm();
    const slots = makeSlots({ hasDeletedExistingFiles: true });
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    act(() => result.current.handleOpenConfirm());

    expect(result.current.isConfirmOpen).toBe(true);
  });
});

describe('useEditPurchasePage - thumbnailModified / resetThumbnail', () => {
  it('thumbnailPreview が初期値と同じとき thumbnailModified = false', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: 'http://server/thumb.jpg' } });
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));
    expect(result.current.thumbnailModified).toBe(false);
  });

  it('setThumbnail を呼ぶと thumbnailModified = true', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: 'http://server/thumb.jpg' } });
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    const file = new File(['img'], 'new.jpg', { type: 'image/jpeg' });
    act(() => result.current.setThumbnail(file, 'blob:new-url'));

    expect(result.current.thumbnailModified).toBe(true);
  });

  it('resetThumbnail を呼ぶと thumbnailModified = false に戻る', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: 'http://server/thumb.jpg' } });
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    const file = new File(['img'], 'new.jpg', { type: 'image/jpeg' });
    act(() => result.current.setThumbnail(file, 'blob:new-url'));
    act(() => result.current.resetThumbnail());

    expect(result.current.thumbnailModified).toBe(false);
    expect(result.current.thumbnailPreview).toBe('http://server/thumb.jpg');
  });
});

describe('useEditPurchasePage - setThumbnailFromPage / thumbnailEntryName', () => {
  it('setThumbnailFromPage が関数として公開されている', () => {
    const { result } = renderHook(() => useEditPurchasePage(makeForm(), makeSlots()));
    expect(typeof result.current.setThumbnailFromPage).toBe('function');
  });

  it('setThumbnailFromPage を呼ぶと thumbnailPreview / thumbnailEntryName / thumbnailModified が更新される', () => {
    const form = makeForm({ content: { id: 1, thumbnailUrl: '' } });
    const { result } = renderHook(() => useEditPurchasePage(form, makeSlots()));
    act(() => result.current.setThumbnailFromPage(2, '/api/contents/1/page/2?q=light', 'img2.jpg'));
    expect(result.current.thumbnailPreview).toBe('/api/contents/1/page/2?q=light');
    expect(result.current.thumbnailEntryName).toBe('img2.jpg');
    expect(result.current.thumbnailModified).toBe(true);
  });
});

describe('useEditPurchasePage - PUT body', () => {
  it('handleConfirmed の PUT body に label が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.label).toBe('ep1');
  });

  it('handleConfirmed の PUT body に variantLabels が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantLabels).toEqual([{ id: 5, label: 'dlc1' }]);
  });

  it('handleConfirmed の PUT body に variantUpdates が含まれる', async () => {
    const form = makeForm();
    const slots = makeSlots();
    const { result } = renderHook(() => useEditPurchasePage(form, slots));

    await act(async () => result.current.handleConfirmed());

    const fetchCall = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(fetchCall[1].body);
    expect(body.variantUpdates).toEqual([
      { id: 5, contentTypeId: null, maturityRatingId: null, score: null, creators: [], tags: [] }
    ]);
  });
});

describe('useEditPurchasePage - パブリッシャー id の送信', () => {
  const putBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    return JSON.parse(call[1].body);
  };

  it('何も触らず保存すると初期 publisherId がそのまま送られる（先着解決に化けない）', async () => {
    const form = makeForm({ publisherId: 42 });
    const { result } = renderHook(() => useEditPurchasePage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().purchase.publisher).toEqual({ id: 42, name: 'PUB' });
  });

  it('publisherId が null なら名前だけ送る（サーバの名前解決に任せる）', async () => {
    const form = makeForm({ publisherId: null });
    const { result } = renderHook(() => useEditPurchasePage(form, makeSlots()));

    await act(async () => result.current.handleConfirmed());

    expect(putBody().purchase.publisher).toEqual({ id: null, name: 'PUB' });
  });
});

describe('useEditPurchasePage - 購入の持ち主（作者）', () => {
  const putBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    return JSON.parse(call[1].body);
  };

  it('作者の種類なら purchase.author だけを送る（サークル側の値が残っていても）', async () => {
    const form = makeForm({
      purchaseOwnerKind: 'author',
      purchaseAuthorName: ' Mika ',
      purchaseAuthorId: 9,
      publisherName: '残り',
      publisherId: 3
    });
    const { result } = renderHook(() => useEditPurchasePage(form, makeSlots()));
    await act(async () => result.current.handleConfirmed());
    expect(putBody().purchase.author).toEqual({ id: 9, name: 'Mika' });
    expect(putBody().purchase.publisher).toBeUndefined();
  });
});
