import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn()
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

import { useAddSocialMediaForm } from './useAddSocialMediaForm';

const mockFile = new File(['content'], 'test.zip', { type: 'application/zip' });
/** メインスロットにファイルが 1 件ある状態。送信系テストは全てここを通す（他ページのテストと同じ形） */
const withMainFile = () => [
  { id: 'main', type: 'main' as const, files: [mockFile], label: 'main', contentTypeId: '' }
];

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(React.Fragment, null, children);

describe('useAddSocialMediaForm - バリデーション', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('title/contentTypeId/authorName 未入力で onValidationError が呼ばれる', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });
    const onValidationError = vi.fn();

    await act(async () => {
      await result.current.handleSubmit([], onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
  });

  it('authorName 未入力で formErrors.author が設定される', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });

    await act(async () => {
      await result.current.handleSubmit([], vi.fn());
    });

    expect(result.current.formErrors.author).toBeTruthy();
  });

  // SNS だけファイル無しで保存できたのは requireMainSlot: false のバグ。他の 2 ページと同じく必須にする
  it('title/contentTypeId/authorName が揃っていてもメインファイル無しは弾かれ、アップロードに進まない', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    const onValidationError = vi.fn();
    await act(async () => {
      await result.current.handleSubmit([], onValidationError);
    });

    expect(onValidationError).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBe('ファイルをアップロードしてください');
    expect(mockEnqueueUpload).not.toHaveBeenCalled();
  });

  it('メインファイルがあれば通過して enqueueUpload される', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    const onValidationError = vi.fn();
    await act(async () => {
      await result.current.handleSubmit(withMainFile(), onValidationError);
    });

    expect(onValidationError).not.toHaveBeenCalled();
    expect(mockEnqueueUpload).toHaveBeenCalled();
  });
});

describe('useAddSocialMediaForm - handleSubmit 送信内容', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      json: vi.fn().mockResolvedValue({ success: true, id: 1 })
    });
  });

  it('socialMedia: { authorName } で POST 送信される', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    await act(async () => {
      await result.current.handleSubmit(withMainFile());
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents',
      expect.objectContaining({ method: 'POST' })
    );
    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.socialMedia).toEqual(expect.objectContaining({ authorName: '作者A' }));
  });

  it('seriesName あり → socialMedia.seriesName が送信される', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
      result.current.setSeriesName('シリーズA');
    });

    await act(async () => {
      await result.current.handleSubmit(withMainFile());
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.seriesName).toBe('シリーズA');
  });

  it('送信成功後に invalidateCache が呼ばれる', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('作者A');
    });

    await act(async () => {
      await result.current.handleSubmit(withMainFile());
    });

    expect(mockInvalidateCache).toHaveBeenCalledTimes(1);
  });
});

describe('useAddSocialMediaForm - 作者 id の保持と送信', () => {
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
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 21, name: 'あおい' }));

    expect(result.current.authorId).toBe(21);
    expect(result.current.authorName).toBe('あおい');
    await act(async () => {});
  });

  it('候補から選んだ id が socialMedia.authorId として送信される', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
    });
    act(() => result.current.selectAuthor({ id: 21, name: 'あおい' }));

    await act(async () => {
      await result.current.handleSubmit(withMainFile());
    });

    expect(postedBody().socialMedia.authorId).toBe(21);
    expect(postedBody().socialMedia.authorName).toBe('あおい');
  });

  it('選択後にテキストを1文字でも編集すると authorId が落ちる', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 21, name: 'あおい' }));
    act(() => result.current.setAuthorName('あおいx'));

    expect(result.current.authorId).toBeNull();
    await act(async () => {});
  });

  it('手入力のみなら authorId キーを送らない（サーバは名前解決する）', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => {
      result.current.setTitle('テストタイトル');
      result.current.setContentTypeId('manga');
      result.current.setAuthorName('新しい作者');
    });

    await act(async () => {
      await result.current.handleSubmit(withMainFile());
    });

    expect(postedBody().socialMedia).not.toHaveProperty('authorId');
    expect(postedBody().socialMedia.authorName).toBe('新しい作者');
  });

  it('resetForm で authorId が null に戻る', async () => {
    const { result } = renderHook(() => useAddSocialMediaForm(), { wrapper });

    act(() => result.current.selectAuthor({ id: 21, name: 'あおい' }));
    act(() => result.current.resetForm());

    expect(result.current.authorId).toBeNull();
    expect(result.current.authorName).toBe('');
    await act(async () => {});
  });
});
