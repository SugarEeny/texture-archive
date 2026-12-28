import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

// react-router-dom のモック
const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [{ id: 'author', name: '著者' }],
    platforms: [],
    publishers: [],
    creators: [],
    creatorsWithId: []
  })
}));

vi.mock('../services/api', () => ({
  api: {
    getTagCategories: vi.fn().mockResolvedValue([]),
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    createTag: vi.fn().mockResolvedValue({ id: 99, name: 'new-tag', categoryId: null })
  }
}));

// useUploadQueue のモック（Uppy は Context に移動済み）
const mockEnqueueUpload = vi.fn();
vi.mock('./useUploadQueue', () => ({
  useUploadQueue: () => ({
    jobs: [],
    enqueueUpload: mockEnqueueUpload,
    retryJob: vi.fn(),
    dismissJob: vi.fn()
  })
}));

// useContentsCache のモック
const mockInvalidateCache = vi.fn();
vi.mock('./useContentsCache', () => ({
  invalidateCache: (...args: unknown[]) => mockInvalidateCache(...args)
}));

import { useAddPurchaseForm } from './useAddPurchaseForm';

const mockFile = new File(['content'], 'test.zip', { type: 'application/zip' });

// UploadQueueProvider を提供するラッパー（useUploadQueue をモックしているので不要だが、
// React コンテキストのエラーを防ぐためにシンプルな wrapper を使用）
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children);

describe('useAddPurchaseForm - score 初期値', () => {
  it('初期値の score は null（未評価）', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    expect(result.current.score).toBeNull();
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('resetForm 後の score は null', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setScore(3);
    });
    expect(result.current.score).toBe(3);

    act(() => {
      result.current.resetForm();
    });
    expect(result.current.score).toBeNull();
    await act(async () => {}); // 非同期 state 更新を flush
  });
});

describe('useAddPurchaseForm - handleSubmit の onValidationError コールバック', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('全必須項目が空の時、onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    await act(async () => {
      await result.current.handleSubmit([], onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
  });

  it('タイトルのみ未入力の時、onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    await act(async () => {
      await result.current.handleSubmit([], onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
  });

  it('全必須項目入力済みの時、onValidationError が呼ばれない', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).not.toHaveBeenCalled();
  });

  it('第2引数を省略しても handleSubmit がエラーを投げない', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    await expect(
      act(async () => {
        await result.current.handleSubmit([]);
      })
    ).resolves.not.toThrow();
  });

  it('全必須項目入力済みの時、enqueueUpload が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockEnqueueUpload).toHaveBeenCalledWith(
      expect.objectContaining({
        contentId: 1,
        contentTitle: 'テストタイトル',
        contentTypeId: 'manga'
      })
    );
  });

  it('送信成功後に invalidateCache が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
    expect(mockInvalidateCache).toHaveBeenCalledWith();
  });

  it('seriesName あり → トップレベル seriesName が送信される', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
      result.current.setSeriesName('シリーズA');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === '/api/contents'
    )!;
    const body = JSON.parse(callArgs[1].body);
    expect(body.seriesName).toBe('シリーズA');
  });

  it('thumbnailBlob が渡された場合、サムネイルエンドポイントに blob が送られる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const thumbnailBlob = new Blob(['fake-image-data'], { type: 'image/jpeg' });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, undefined, thumbnailBlob);
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents/1/thumbnail',
      expect.objectContaining({ method: 'POST', body: thumbnailBlob })
    );
  });
});

describe('useAddPurchaseForm - メインスロットのファイルバリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('メインスロットにファイルがない場合、onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
    expect(mockEnqueueUpload).not.toHaveBeenCalled();
  });
});

describe('useAddPurchaseForm - 差分スロットのファイルバリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('差分スロットにファイルがない場合、onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [], label: 'patch', contentTypeId: 'manga' } // ファイルなし
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
    expect(mockEnqueueUpload).not.toHaveBeenCalled();
  });
});

describe('useAddPurchaseForm - validate() の onSlotError コールバック', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('メインスロットにファイルがない場合、onSlotError("main") が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onSlotError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, undefined, undefined, undefined, undefined);
    });

    // handleSubmit は onSlotError を渡せないが、validate() を直接呼べるので直接テスト
    act(() => {
      result.current.validate(fileSlots, undefined, onSlotError);
    });

    expect(onSlotError).toHaveBeenCalledWith('main');
  });

  it('差分スロットにファイルがない場合、onSlotError(variantId) が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onSlotError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [], label: 'patch', contentTypeId: 'manga' }
    ];

    act(() => {
      result.current.validate(fileSlots, undefined, onSlotError);
    });

    expect(onSlotError).toHaveBeenCalledWith('v1');
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('contentTypeId 未選択の差分スロットがある場合、onSlotError(variantId) が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onSlotError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [mockFile], label: 'patch', contentTypeId: '' }
    ];

    act(() => {
      result.current.validate(fileSlots, undefined, onSlotError);
    });

    expect(onSlotError).toHaveBeenCalledWith('v1');
    await act(async () => {}); // 非同期 state 更新を flush
  });

  it('フォームフィールドエラーの場合、onSlotError は呼ばれない', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onSlotError = vi.fn();

    // title 未入力のまま
    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    act(() => {
      result.current.validate(fileSlots, undefined, onSlotError);
    });

    expect(onSlotError).not.toHaveBeenCalled();
    await act(async () => {}); // 非同期 state 更新を flush
  });
});

describe('useAddPurchaseForm - 差分スロットの contentTypeId バリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('contentTypeId が未選択の差分スロットがある場合、onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [mockFile], label: 'patch', contentTypeId: '' } // variantType 未選択 // variantType 未選択
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
    expect(mockEnqueueUpload).not.toHaveBeenCalled();
  });

  it('contentTypeId が選択済みの差分スロットがある場合、通常通り進む', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    const onValidationError = vi.fn();

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      {
        id: 'v1',
        type: 'variant' as const,
        files: [mockFile],
        label: 'patch',
        contentTypeId: 'manga'
      } // 選択済み
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).not.toHaveBeenCalled();
    expect(mockEnqueueUpload).toHaveBeenCalled();
  });

  it('contentTypeId 未選択の差分スロットがある場合、variantErrors にそのスロット ID が含まれる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [mockFile], label: 'patch', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, vi.fn());
    });

    expect(result.current.variantErrors.has('v1')).toBe(true);
  });

  it('clearVariantError を呼ぶと variantErrors から該当 ID が削除される', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' },
      { id: 'v1', type: 'variant' as const, files: [mockFile], label: 'patch', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots, vi.fn());
    });

    expect(result.current.variantErrors.has('v1')).toBe(true);

    act(() => {
      result.current.clearVariantError('v1');
    });

    expect(result.current.variantErrors.has('v1')).toBe(false);
  });
});

describe('useAddPurchaseForm - パブリッシャー id の保持と送信', () => {
  const fileSlots = [
    { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
  ];

  const postedBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => c[0] === '/api/contents'
    )!;
    return JSON.parse(call[1].body);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('候補から選ぶと publisherId と publisherName が同時に確定する', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => result.current.selectPublisher({ id: 7, name: 'あかつき社' }));

    expect(result.current.publisherId).toBe(7);
    expect(result.current.publisherName).toBe('あかつき社');
    await act(async () => {});
  });

  it('候補から選んだ id が purchase.publisher.id として送信される', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });
    act(() => result.current.selectPublisher({ id: 7, name: 'あかつき社' }));

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(postedBody().purchase.publisher).toEqual({ id: 7, name: 'あかつき社' });
  });

  it('選択後にテキストを1文字でも編集すると publisherId が落ちる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => result.current.selectPublisher({ id: 7, name: 'あかつき社' }));
    act(() => result.current.setPublisherName('あかつき社x'));

    expect(result.current.publisherId).toBeNull();
    await act(async () => {});
  });

  it('選択後に手で編集した名前は id なしで送信される（同名別人への誤保存を防ぐ）', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });
    act(() => result.current.selectPublisher({ id: 7, name: 'あかつき社' }));
    act(() => result.current.setPublisherName('あおぞら社'));

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(postedBody().purchase.publisher).toEqual({ id: null, name: 'あおぞら社' });
  });

  it('手入力のみなら publisher.id は null で送信される', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('新しい出版社');
    });

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(postedBody().purchase.publisher).toEqual({ id: null, name: '新しい出版社' });
  });

  it('resetForm で publisherId が null に戻る', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });

    act(() => result.current.selectPublisher({ id: 7, name: 'あかつき社' }));
    act(() => result.current.resetForm());

    expect(result.current.publisherId).toBeNull();
    expect(result.current.publisherName).toBe('');
    await act(async () => {});
  });
});

describe('useAddPurchaseForm - 記事本文を取り込んだときの本体スロット必須', () => {
  const emptyMain = [
    { id: 'main', type: 'main' as const, files: [], label: '', contentTypeId: '' }
  ];

  function fill(result: { current: ReturnType<typeof useAddPurchaseForm> }) {
    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('テストサークル');
    });
  }

  it('既定ではファイルが無いと「ファイルをアップロードしてください」で弾く', () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    fill(result);
    let ok = true;
    act(() => {
      ok = result.current.validate(emptyMain);
    });
    expect(ok).toBe(false);
  });

  it('setAllowEmptyMain(true) ならファイルなしで通り、false に戻すと再び弾く', () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    fill(result);
    act(() => result.current.setAllowEmptyMain(true));
    let ok = false;
    act(() => {
      ok = result.current.validate(emptyMain);
    });
    expect(ok).toBe(true);

    act(() => result.current.setAllowEmptyMain(false));
    act(() => {
      ok = result.current.validate(emptyMain);
    });
    expect(ok).toBe(false);
  });

  it('作品形式が article ならファイルなしで通り、manga に戻すと再び弾く', () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    fill(result);
    act(() => result.current.setContentTypeId('article'));
    let ok = false;
    act(() => {
      ok = result.current.validate(emptyMain);
    });
    expect(ok).toBe(true);

    act(() => result.current.setContentTypeId('manga'));
    act(() => {
      ok = result.current.validate(emptyMain);
    });
    expect(ok).toBe(false);
  });

  it('必須を外しても空の variant は弾く', () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    fill(result);
    act(() => result.current.setAllowEmptyMain(true));
    let ok = true;
    act(() => {
      ok = result.current.validate([
        ...emptyMain,
        { id: 'v1', type: 'variant' as const, files: [], label: '', contentTypeId: 'manga' }
      ]);
    });
    expect(ok).toBe(false);
  });
});

describe('useAddPurchaseForm - 購入の持ち主（作者）', () => {
  const fileSlots = [
    { id: 'main', files: [mockFile], type: 'main' as const, label: 'main', contentTypeId: '' }
  ] as unknown as Parameters<ReturnType<typeof useAddPurchaseForm>['handleSubmit']>[0];

  const postedBody = () => {
    const call = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => String(c[0]).includes('/contents') && c[1]?.method === 'POST'
    )!;
    return JSON.parse(call[1].body);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('初期の種類はサークル', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    expect(result.current.purchaseOwnerKind).toBe('publisher');
    await act(async () => {});
  });

  it('作者を選ぶと種類が作者になり、purchase.author だけが送られる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('残ったサークル');
    });
    act(() => result.current.selectPurchaseAuthor({ id: 9, name: 'Mika Aoyama' }));
    expect(result.current.purchaseOwnerKind).toBe('author');
    expect(result.current.purchaseAuthorId).toBe(9);

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });
    const purchase = postedBody().purchase;
    expect(purchase.author).toEqual({ id: 9, name: 'Mika Aoyama' });
    expect(purchase.publisher).toBeUndefined();
  });

  it('作者の名前を手入力すると id なしで送られる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPurchaseAuthorName('新しい作者');
    });
    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });
    expect(postedBody().purchase.author).toEqual({ id: null, name: '新しい作者' });
  });

  it('今の種類が空なら、もう片方に値があっても必須エラーになる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setPublisherName('サークルX');
    });
    act(() => result.current.setPurchaseOwnerKind('author'));
    let ok = true;
    act(() => {
      ok = result.current.validate(fileSlots);
    });
    expect(ok).toBe(false);
    expect(result.current.formErrors.publisher).toBe(
      'パブリッシャーか作者のどちらかを入れてください'
    );
  });

  it('resetForm で種類がサークルに戻り作者も空になる', async () => {
    const { result } = renderHook(() => useAddPurchaseForm(), { wrapper });
    act(() => result.current.selectPurchaseAuthor({ id: 9, name: 'Mika Aoyama' }));
    act(() => result.current.resetForm());
    expect(result.current.purchaseOwnerKind).toBe('publisher');
    expect(result.current.purchaseAuthorName).toBe('');
    expect(result.current.purchaseAuthorId).toBeNull();
    await act(async () => {});
  });
});
