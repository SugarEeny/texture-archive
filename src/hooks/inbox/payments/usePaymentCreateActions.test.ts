import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: {
    createCreator: vi.fn(),
    uploadCreatorIcon: vi.fn(),
    uploadCreatorCover: vi.fn(),
    createSubscriptionPlan: vi.fn(),
    uploadSubscriptionPlanBanner: vi.fn()
  }
}));
const refresh = vi.fn();
vi.mock('../../../contexts/useMasterData', () => ({ useMasterData: () => ({ refresh }) }));

import { api } from '../../../services/api';
import { usePaymentCreateActions } from './usePaymentCreateActions';

const mockCreateCreator = vi.mocked(api.createCreator);
const mockCreatePlan = vi.mocked(api.createSubscriptionPlan);

function setup(authorId: number | null = 5) {
  const onCreatorCreated = vi.fn();
  const onPlanCreated = vi.fn();
  const view = renderHook(() =>
    usePaymentCreateActions({ authorId, onCreatorCreated, onPlanCreated })
  );
  return { ...view, onCreatorCreated, onPlanCreated };
}

beforeEach(() => {
  vi.clearAllMocks();
  refresh.mockResolvedValue(undefined);
});

describe('usePaymentCreateActions: クリエイターをその場で作る（名前で一致が無いとき）', () => {
  it('名前だけで作成し、MasterData を取り直してから、作った id を返す', async () => {
    mockCreateCreator.mockResolvedValue({ id: 42 } as never);
    const { result, onCreatorCreated } = setup();

    await act(async () => {
      await result.current.createCreatorByName('  佐藤花子  ');
    });

    expect(mockCreateCreator).toHaveBeenCalledWith({ name: '佐藤花子' });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onCreatorCreated).toHaveBeenCalledWith(42);
    expect(mockCreateCreator.mock.invocationCallOrder[0]).toBeLessThan(
      refresh.mock.invocationCallOrder[0]
    );
    expect(result.current.error).toBeNull();
  });

  it('失敗したら error に文言を載せ、id は返さない（二重押しの間は busy）', async () => {
    mockCreateCreator.mockRejectedValue(new Error('同名のクリエイターがいます'));
    const { result, onCreatorCreated } = setup();

    await act(async () => {
      await result.current.createCreatorByName('佐藤花子');
    });

    expect(result.current.error).toBe('同名のクリエイターがいます');
    expect(onCreatorCreated).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });
});

describe('usePaymentCreateActions: クリエイターのダイアログ（同名別人がいるとき）', () => {
  it('開閉の状態を持ち、保存すると作成・アイコン・取り直し・閉じる・id を返す', async () => {
    mockCreateCreator.mockResolvedValue({ id: 7 } as never);
    const { result, onCreatorCreated } = setup();
    expect(result.current.creatorDialogOpen).toBe(false);
    act(() => result.current.openCreatorDialog());
    expect(result.current.creatorDialogOpen).toBe(true);

    const icon = new File(['x'], 'i.png');
    await act(async () => {
      await result.current.submitCreator({
        name: '同名',
        distinguishingText: '声優',
        iconFile: icon,
        removeIcon: false,
        aliases: ['別名']
      });
    });

    expect(mockCreateCreator).toHaveBeenCalledWith({
      name: '同名',
      distinguishingText: '声優',
      aliases: ['別名']
    });
    expect(api.uploadCreatorIcon).toHaveBeenCalledWith(7, icon);
    expect(refresh).toHaveBeenCalled();
    expect(result.current.creatorDialogOpen).toBe(false);
    expect(onCreatorCreated).toHaveBeenCalledWith(7);
  });

  it('adult を選んでいれば createCreator へ転送し、触っていなければ付けない', async () => {
    mockCreateCreator.mockResolvedValue({ id: 9 } as never);
    const { result } = setup();
    const base = { name: '成人', distinguishingText: null, iconFile: null, removeIcon: false };
    await act(async () => {
      await result.current.submitCreator({ ...base, adult: true });
    });
    expect(mockCreateCreator).toHaveBeenLastCalledWith({
      name: '成人',
      distinguishingText: null,
      adult: true
    });
    await act(async () => {
      await result.current.submitCreator(base);
    });
    expect(mockCreateCreator.mock.lastCall?.[0]).not.toHaveProperty('adult');
  });

  it('cover=set なら作成後にカバーを登録する。画像が失敗しても取り直し、エラーは投げ直す', async () => {
    mockCreateCreator.mockResolvedValue({ id: 8 } as never);
    const cover = new File(['x'], 'c.png', { type: 'image/png' });
    const { result, onCreatorCreated } = setup();

    await act(async () => {
      await result.current.submitCreator({
        name: '同名',
        distinguishingText: null,
        iconFile: null,
        removeIcon: false,
        cover: { kind: 'set', file: cover }
      });
    });
    expect(api.uploadCreatorCover).toHaveBeenCalledWith(8, cover);
    expect(onCreatorCreated).toHaveBeenCalledWith(8);

    vi.mocked(api.uploadCreatorCover).mockRejectedValue(new Error('SVG は使えません'));
    refresh.mockClear();
    await act(async () => {
      await expect(
        result.current.submitCreator({
          name: '同名',
          distinguishingText: null,
          iconFile: null,
          removeIcon: false,
          cover: { kind: 'set', file: cover }
        })
      ).rejects.toThrow('SVG は使えません');
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('cover 未指定・clear ではカバーの API を呼ばない', async () => {
    mockCreateCreator.mockResolvedValue({ id: 9 } as never);
    const { result } = setup();
    const base = { name: '同名', distinguishingText: null, iconFile: null, removeIcon: false };

    await act(async () => {
      await result.current.submitCreator(base);
      await result.current.submitCreator({ ...base, cover: { kind: 'clear' } });
    });
    expect(api.uploadCreatorCover).not.toHaveBeenCalled();
  });

  it('作成が失敗したら投げ直し（ダイアログが文言を出す）、閉じない', async () => {
    mockCreateCreator.mockRejectedValue(new Error('失敗'));
    const { result, onCreatorCreated } = setup();
    act(() => result.current.openCreatorDialog());

    await act(async () => {
      await expect(
        result.current.submitCreator({
          name: 'x',
          distinguishingText: null,
          iconFile: null,
          removeIcon: false
        })
      ).rejects.toThrow('失敗');
    });
    expect(result.current.creatorDialogOpen).toBe(true);
    expect(onCreatorCreated).not.toHaveBeenCalled();
  });

  it('閉じる操作で閉じる', () => {
    const { result } = setup();
    act(() => result.current.openCreatorDialog());
    act(() => result.current.closeCreatorDialog());
    expect(result.current.creatorDialogOpen).toBe(false);
  });
});

describe('usePaymentCreateActions: プランのダイアログ', () => {
  it('押したカードのキーを覚えて開き、保存するとプランを作って onPlanCreated(planId, cardKey)', async () => {
    mockCreatePlan.mockResolvedValue({ id: 99 } as never);
    const { result, onPlanCreated } = setup(5);
    act(() => result.current.openPlanDialog('new::1,2'));
    expect(result.current.planDialog).toEqual({ cardKey: 'new::1,2' });

    await act(async () => {
      await result.current.submitPlan({ name: '標準', tier: 1, authorId: 5, description: null });
    });

    expect(mockCreatePlan).toHaveBeenCalledWith({
      name: '標準',
      tier: 1,
      authorId: 5,
      description: null
    });
    expect(onPlanCreated).toHaveBeenCalledWith(99, 'new::1,2');
    expect(result.current.planDialog).toBeNull();
  });

  it('入力した説明文は作成 API に渡る（黙って捨てない）', async () => {
    mockCreatePlan.mockResolvedValue({ id: 99 } as never);
    const { result } = setup(5);
    act(() => result.current.openPlanDialog('k'));

    await act(async () => {
      await result.current.submitPlan({ name: '標準', tier: 1, authorId: 5, description: '特典' });
    });

    expect(mockCreatePlan).toHaveBeenCalledWith({
      name: '標準',
      tier: 1,
      authorId: 5,
      description: '特典'
    });
  });

  it('バナーを選んでいれば、作成後に登録する。画像が失敗しても作成済みのプランは返す', async () => {
    mockCreatePlan.mockResolvedValue({ id: 99 } as never);
    vi.mocked(api.uploadSubscriptionPlanBanner).mockRejectedValue(new Error('画像が不正'));
    const { result, onPlanCreated } = setup(5);
    act(() => result.current.openPlanDialog('k'));
    const file = new File(['x'], 'b.png');

    await act(async () => {
      await expect(
        result.current.submitPlan({
          name: '標準',
          tier: 1,
          authorId: 5,
          description: null,
          banner: { kind: 'set', file }
        })
      ).rejects.toThrow('画像が不正');
    });

    expect(api.uploadSubscriptionPlanBanner).toHaveBeenCalledWith(99, file);
    // プランは作られているので、ページは取り直して下書きへ反映できる
    expect(onPlanCreated).toHaveBeenCalledWith(99, 'k');
  });

  it('作成が失敗したら投げ直し、閉じない・onPlanCreated も呼ばない', async () => {
    mockCreatePlan.mockRejectedValue(new Error('同名のプランがあります'));
    const { result, onPlanCreated } = setup(5);
    act(() => result.current.openPlanDialog('k'));
    await act(async () => {
      await expect(
        result.current.submitPlan({ name: '標準', tier: 1, authorId: 5, description: null })
      ).rejects.toThrow('同名のプランがあります');
    });
    expect(result.current.planDialog).toEqual({ cardKey: 'k' });
    expect(onPlanCreated).not.toHaveBeenCalled();
  });

  it('閉じる操作で閉じる。作者（authorId）はそのまま返す', () => {
    const { result } = setup(5);
    act(() => result.current.openPlanDialog('k'));
    act(() => result.current.closePlanDialog());
    expect(result.current.planDialog).toBeNull();
    expect(result.current.authorId).toBe(5);
  });
});
