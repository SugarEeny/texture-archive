import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCreators } from './useCreators';
import { api } from '../services/api';
import type { CreatorWithUsage } from '../services/api';
import type { BannerChange } from '../utils/bannerImage';

vi.mock('../services/api');

// プラン・契約の作者の選択肢は master-data から引くので、変更後にそちらも読み直す
const mockMasterRefresh = vi.fn(async () => {});
vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: mockMasterRefresh })
}));

const creator: CreatorWithUsage = {
  id: 3,
  name: '新クリエイター',
  distinguishingText: null,
  iconPath: null,
  coverPath: null,
  usageCount: 0,
  links: [],
  aliases: [],
  adult: null,
  roleIds: []
};

const file = new File([new Uint8Array([1])], 'cover.png', { type: 'image/png' });
const setCover: BannerChange = { kind: 'set', file };
const clearCover: BannerChange = { kind: 'clear' };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreators).mockResolvedValue([]);
  vi.mocked(api.createCreator).mockResolvedValue(creator);
  vi.mocked(api.updateCreator).mockResolvedValue(creator);
  vi.mocked(api.uploadCreatorCover).mockResolvedValue(undefined);
  vi.mocked(api.deleteCreatorCover).mockResolvedValue(undefined);
});

async function setup() {
  const view = renderHook(() => useCreators());
  await act(async () => {});
  return view;
}

describe('useCreators の、プラン・契約の作者の選択肢への反映', () => {
  it('開いただけでは master-data を取り直さない', async () => {
    await setup();
    expect(mockMasterRefresh).not.toHaveBeenCalled();
  });

  it.each([
    ['追加', (h: ReturnType<typeof useCreators>) => h.createCreator({ name: '新クリエイター' })],
    ['変更', (h: ReturnType<typeof useCreators>) => h.updateCreator(1, { name: '更新' })],
    ['削除', (h: ReturnType<typeof useCreators>) => h.deleteCreator(1)],
    ['統合・アイコンの後の再取得', (h: ReturnType<typeof useCreators>) => h.refresh()]
  ])('%s の後に master-data も取り直す', async (_label, run) => {
    const { result } = await setup();
    await act(async () => {
      await run(result.current);
    });
    expect(mockMasterRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('useCreators のカバー画像', () => {
  it('createCreator の cover 未指定では画像 API を呼ばない', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.createCreator({ name: '新クリエイター' });
    });
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
    expect(api.deleteCreatorCover).not.toHaveBeenCalled();
  });

  it('createCreator の cover=set は作成された id でアップロードし、その後で再取得する', async () => {
    const { result } = await setup();
    let created: CreatorWithUsage | undefined;
    await act(async () => {
      created = await result.current.createCreator({ name: '新クリエイター' }, setCover);
    });
    expect(created).toEqual(creator);
    expect(api.uploadCreatorCover).toHaveBeenCalledWith(3, file);
    expect(api.getCreators).toHaveBeenCalledTimes(2);
    const upload = vi.mocked(api.uploadCreatorCover).mock.invocationCallOrder[0];
    const refetch = vi.mocked(api.getCreators).mock.invocationCallOrder[1];
    expect(upload).toBeLessThan(refetch);
  });

  it('createCreator の cover=clear は作成時には意味が無いので無視する', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.createCreator({ name: '新クリエイター' }, clearCover);
    });
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
    expect(api.deleteCreatorCover).not.toHaveBeenCalled();
  });

  it('createCreator はアップロードが失敗しても一覧を取り直し、エラーを投げ直す', async () => {
    vi.mocked(api.uploadCreatorCover).mockRejectedValue(new Error('SVG は使えません'));
    const { result } = await setup();
    await act(async () => {
      await expect(
        result.current.createCreator({ name: '新クリエイター' }, setCover)
      ).rejects.toThrow('SVG は使えません');
    });
    expect(api.getCreators).toHaveBeenCalledTimes(2);
  });

  it('createCreator は本体の作成に失敗したら画像も取り直しもしない', async () => {
    vi.mocked(api.createCreator).mockRejectedValue(new Error('重複'));
    const { result } = await setup();
    await act(async () => {
      await expect(
        result.current.createCreator({ name: '新クリエイター' }, setCover)
      ).rejects.toThrow('重複');
    });
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
    expect(api.getCreators).toHaveBeenCalledTimes(1);
  });

  it('updateCreator の cover 未指定では画像 API を呼ばない', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateCreator(1, { name: '更新' });
    });
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
    expect(api.deleteCreatorCover).not.toHaveBeenCalled();
  });

  it('updateCreator の cover=set は更新の後に同じ id でアップロードする', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateCreator(1, { name: '更新' }, setCover);
    });
    expect(api.uploadCreatorCover).toHaveBeenCalledWith(1, file);
    expect(api.deleteCreatorCover).not.toHaveBeenCalled();
    const update = vi.mocked(api.updateCreator).mock.invocationCallOrder[0];
    const upload = vi.mocked(api.uploadCreatorCover).mock.invocationCallOrder[0];
    expect(update).toBeLessThan(upload);
  });

  it('updateCreator の cover=clear は DELETE を呼ぶ', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.updateCreator(1, { name: '更新' }, clearCover);
    });
    expect(api.deleteCreatorCover).toHaveBeenCalledWith(1);
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
  });

  it('updateCreator は画像 API が失敗しても一覧を取り直し、エラーを投げ直す', async () => {
    vi.mocked(api.deleteCreatorCover).mockRejectedValue(new Error('削除失敗'));
    const { result } = await setup();
    await act(async () => {
      await expect(result.current.updateCreator(1, { name: '更新' }, clearCover)).rejects.toThrow(
        '削除失敗'
      );
    });
    expect(api.getCreators).toHaveBeenCalledTimes(2);
  });
});
