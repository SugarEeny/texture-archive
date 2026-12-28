import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createMockCreatorInboxItem as mk } from '../../../test-utils/mockCreatorInboxItem';
import type { CreatorConfirmResponse } from '../../../services/api/inboxCreatorsApi';

vi.mock('../../../services/api', () => ({
  api: { getInboxCreatorProfile: vi.fn(), confirmInboxCreator: vi.fn() }
}));

import { api } from '../../../services/api';
import { useProfileTab } from './useProfileTab';

const mockDetail = vi.mocked(api.getInboxCreatorProfile);
const mockConfirm = vi.mocked(api.confirmInboxCreator);

const detail = (name: string) => ({ profile: { name }, master: null, rows: [] });
const ok = (over: Partial<CreatorConfirmResponse> = {}): CreatorConfirmResponse => ({
  outcome: 'created',
  plans: { created: 0, updated: 0, bound: 0, renameSkipped: [], conflicts: [] },
  banners: { written: 0, failed: 0 },
  profile: { icon: 'written', cover: 'none', adult: 'none', linksAdded: 1 },
  ...over
});

beforeEach(() => vi.clearAllMocks());

describe('useProfileTab の詳細の取得', () => {
  it('profile.id と選択中のクリエイターで取る', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    const { result } = renderHook(() =>
      useProfileTab({ item: mk(), selectedCreatorId: 7, reload: vi.fn() })
    );
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    expect(mockDetail).toHaveBeenCalledWith(10, 7);
  });

  it('選択が変わったら取り直し、その間は古い応答を出さない', async () => {
    mockDetail.mockResolvedValueOnce(detail('A') as never);
    const { result, rerender } = renderHook(
      ({ id }) => useProfileTab({ item: mk(), selectedCreatorId: id, reload: vi.fn() }),
      { initialProps: { id: 7 as number | null } }
    );
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    mockDetail.mockResolvedValueOnce(detail('B') as never);
    rerender({ id: null });
    expect(result.current.detail).toBeNull();
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    expect(mockDetail).toHaveBeenLastCalledWith(10, null);
  });

  it('プロフィールが無い人は取らない', () => {
    const { result } = renderHook(() =>
      useProfileTab({ item: mk({ profile: null }), selectedCreatorId: 7, reload: vi.fn() })
    );
    expect(mockDetail).not.toHaveBeenCalled();
    expect(result.current.detail).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it('失敗は error に出す', async () => {
    mockDetail.mockRejectedValue(new Error('見つかりません'));
    const { result } = renderHook(() =>
      useProfileTab({ item: mk(), selectedCreatorId: 7, reload: vi.fn() })
    );
    await waitFor(() => expect(result.current.detailError).toBe('見つかりません'));
  });
});

describe('useProfileTab の確定', () => {
  it('選択が無ければ確定しない', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    const { result } = renderHook(() =>
      useProfileTab({ item: mk(), selectedCreatorId: null, reload: vi.fn() })
    );
    await act(() => result.current.confirm());
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it('成功したら結果の文を出し、一覧とタブの詳細を取り直して onConfirmed を呼ぶ', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    mockConfirm.mockResolvedValue(ok());
    const reload = vi.fn();
    const onConfirmed = vi.fn();
    const { result } = renderHook(() =>
      useProfileTab({ item: mk({ externalId: 'x' }), selectedCreatorId: 7, reload, onConfirmed })
    );
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    await act(() => result.current.confirm());
    expect(mockConfirm).toHaveBeenCalledWith({ platformId: 1, externalId: 'x', creatorId: 7 });
    expect(result.current.message).toBe('アイコンとリンク 1 件を反映しました');
    expect(result.current.error).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockDetail).toHaveBeenCalledTimes(2));
  });

  it('実行中は isConfirming で、二重に押しても 1 回だけ送る', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    let resolve!: (r: CreatorConfirmResponse) => void;
    mockConfirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() =>
      useProfileTab({ item: mk(), selectedCreatorId: 7, reload: vi.fn() })
    );
    let first!: Promise<void>;
    act(() => {
      first = result.current.confirm();
      void result.current.confirm();
    });
    expect(result.current.isConfirming).toBe(true);
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve(ok());
      await first;
    });
    expect(result.current.isConfirming).toBe(false);
  });

  it('失敗したら error を出し、取り直さない', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    mockConfirm.mockRejectedValue(new Error('権限がありません'));
    const reload = vi.fn();
    const { result } = renderHook(() =>
      useProfileTab({ item: mk(), selectedCreatorId: 7, reload })
    );
    await act(() => result.current.confirm());
    expect(result.current.error).toBe('権限がありません');
    expect(result.current.message).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('プロフィールが無い人も、対応づけ + プランの登録として確定できる', async () => {
    mockConfirm.mockResolvedValue(
      ok({
        profile: null,
        plans: { created: 2, updated: 0, bound: 0, renameSkipped: [], conflicts: [] }
      })
    );
    const { result } = renderHook(() =>
      useProfileTab({ item: mk({ profile: null }), selectedCreatorId: 7, reload: vi.fn() })
    );
    await act(() => result.current.confirm());
    expect(mockConfirm).toHaveBeenCalledTimes(1);
    expect(result.current.message).toBe('プラン 2 件を登録しました');
  });

  it('結果は確定した人に結びつき、別の人を見たら出さない', async () => {
    mockDetail.mockResolvedValue(detail('A') as never);
    mockConfirm.mockResolvedValue(ok());
    const { result, rerender } = renderHook(
      ({ ext }) =>
        useProfileTab({ item: mk({ externalId: ext }), selectedCreatorId: 7, reload: vi.fn() }),
      { initialProps: { ext: 'a' } }
    );
    await act(() => result.current.confirm());
    expect(result.current.message).not.toBeNull();
    rerender({ ext: 'b' });
    expect(result.current.message).toBeNull();
  });
});
