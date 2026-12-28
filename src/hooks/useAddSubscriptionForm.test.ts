import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn()
}));

const mockCreateSubscriptionPlan = vi
  .fn()
  .mockResolvedValue({ id: 10, name: '新プラン', tier: 2, authorId: null });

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
    createTag: vi.fn().mockResolvedValue({ id: 99, name: 'new-tag', categoryId: null }),
    createPriceRecord: vi.fn().mockResolvedValue({}),
    createSubscriptionPlan: (...args: unknown[]) => mockCreateSubscriptionPlan(...args)
  }
}));

const mockEnqueueUpload = vi.fn();
vi.mock('./useUploadQueue', () => ({
  useUploadQueue: () => ({
    jobs: [],
    enqueueUpload: mockEnqueueUpload,
    retryJob: vi.fn(),
    dismissJob: vi.fn()
  })
}));

const mockInvalidateCache = vi.fn();
vi.mock('./useContentsCache', () => ({
  invalidateCache: (...args: unknown[]) => mockInvalidateCache(...args)
}));

import { useAddSubscriptionForm } from './useAddSubscriptionForm';

const mockFile = new File(['content'], 'test.zip', { type: 'application/zip' });

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children);

describe('useAddSubscriptionForm - バリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('title/contentTypeId/authorName 未入力で onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });
    const onValidationError = vi.fn();

    await act(async () => {
      await result.current.handleSubmit([], onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
  });

  it('authorName 未入力で formErrors.author が設定される', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });

    await act(async () => {
      await result.current.handleSubmit([], vi.fn());
    });

    expect(result.current.formErrors.author).toBeTruthy();
  });

  it('planId は任意 - authorName のみで送信できる', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    const onValidationError = vi.fn();
    await act(async () => {
      await result.current.handleSubmit(fileSlots, onValidationError);
    });

    expect(onValidationError).not.toHaveBeenCalled();
    expect(mockEnqueueUpload).toHaveBeenCalled();
  });
});

describe('useAddSubscriptionForm - handleSubmit 送信内容', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('authorName のみ → subscription: { authorName, planId: null } で POST 送信', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents',
      expect.objectContaining({ method: 'POST' })
    );
    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.subscription).toEqual(
      expect.objectContaining({ authorName: '作者A', planId: null })
    );
  });

  it('authorName + planId あり → subscription.planId が設定される', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
      result.current.setPlanId(5);
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.subscription.planId).toBe(5);
  });

  it('planId=空 && planName あり && planTier → createSubscriptionPlan が呼ばれ、そのIDでPOST送信', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
      result.current.setPlanName('新プラン');
      result.current.setPlanTier(2);
      // planId は設定しない（空のまま）
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockCreateSubscriptionPlan).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 2,
      authorName: '作者A'
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.subscription.planId).toBe(10);
  });

  it('planId=空 && planName あり && planTier=空 → tier=1（デフォルト）でplan作成', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
      result.current.setPlanName('新プラン');
      // planTier は設定しない（空のまま）
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockCreateSubscriptionPlan).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 1,
      authorName: '作者A'
    });
  });

  it('authorId が確定していればプラン作成も id で行う（名前だと同名別人の下に作られる）', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.selectAuthor({ id: 77, name: '作者A' });
      result.current.setPlanName('新プラン');
      result.current.setPlanTier(2);
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockCreateSubscriptionPlan).toHaveBeenCalledWith({
      name: '新プラン',
      tier: 2,
      authorId: 77
    });
    // 読みは id で絞れているのに書きが名前解決だと、作った直後に候補へ現れず増殖する
    expect(mockCreateSubscriptionPlan).not.toHaveBeenCalledWith(
      expect.objectContaining({ authorName: expect.anything() })
    );
  });

  it('送信成功後に invalidateCache が呼ばれる', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    const fileSlots = [
      { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
    ];

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });
});

describe('useAddSubscriptionForm - 作者 id の保持と送信', () => {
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

  it('候補から選ぶと authorId と authorName が同時に確定する', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 12, name: 'あかり' }));

    expect(result.current.authorId).toBe(12);
    expect(result.current.authorName).toBe('あかり');
    await act(async () => {});
  });

  it('候補から選んだ id が subscription.authorId として送信される', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });
    act(() => result.current.selectAuthor({ id: 12, name: 'あかり' }));

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(postedBody().subscription.authorId).toBe(12);
    expect(postedBody().subscription.authorName).toBe('あかり');
  });

  it('選択後にテキストを1文字でも編集すると authorId が落ちる', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 12, name: 'あかり' }));
    act(() => result.current.setAuthorName('あかりx'));

    expect(result.current.authorId).toBeNull();
    await act(async () => {});
  });

  it('手入力のみなら authorId キーを送らない（サーバは名前解決する）', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('新しい作者');
    });

    await act(async () => {
      await result.current.handleSubmit(fileSlots);
    });

    expect(postedBody().subscription).not.toHaveProperty('authorId');
    expect(postedBody().subscription.authorName).toBe('新しい作者');
  });

  it('resetForm で authorId が null に戻る', async () => {
    const { result } = renderHook(() => useAddSubscriptionForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 12, name: 'あかり' }));
    act(() => result.current.resetForm());

    expect(result.current.authorId).toBeNull();
    expect(result.current.authorName).toBe('');
    await act(async () => {});
  });
});
