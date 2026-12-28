import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('../../services/api', () => ({
  api: {
    getPeopleSuggestions: vi.fn(),
    getSeriesSuggestions: vi.fn(),
    getSubscriptionPlans: vi.fn(),
    changeContentKind: vi.fn()
  }
}));

import { api } from '../../services/api';
import { MasterDataContext, type MasterDataContextValue } from '../../contexts/MasterContext';
import { createMockContentDetail, createMockPriceRecord } from '../../test-utils/mockContentDetail';
import { ChangeContentKindDialog } from './ChangeContentKindDialog';

const mockApi = vi.mocked(api);

const MASTER: MasterDataContextValue = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [
    { id: '1', name: 'ストアA', type: 'purchase' },
    { id: '2', name: 'サブスクA', type: 'subscription' }
  ],
  creatorsWithId: [],
  isLoaded: true,
  refresh: async () => {}
};

const subDetail = createMockContentDetail({
  id: 5,
  title: '差分イラスト集',
  platformType: 'subscription',
  platformName: 'サブスクA',
  authorName: '月影すみれ',
  authorId: 10,
  subscriptionPlanName: '500円プラン',
  priceRecords: [createMockPriceRecord({ expiresAt: '2026-01-01T00:00:00.000Z' })]
});
const circleDetail = createMockContentDetail({
  id: 6,
  platformType: 'purchase',
  platformName: 'ストアA',
  publisherName: 'クリムゾンサークル',
  publisherId: 5
});

beforeEach(() => {
  vi.clearAllMocks();
  mockApi.getPeopleSuggestions.mockResolvedValue({ creators: [], publishers: [] });
  mockApi.getSeriesSuggestions.mockResolvedValue([]);
  mockApi.getSubscriptionPlans.mockResolvedValue([]);
});

function Wrap({ children }: { children: ReactNode }) {
  return <MasterDataContext.Provider value={MASTER}>{children}</MasterDataContext.Provider>;
}

function setup(detail = subDetail, open = true) {
  const onOpenChange = vi.fn();
  const onChanged = vi.fn();
  render(
    <Wrap>
      <ChangeContentKindDialog
        detail={detail}
        open={open}
        onOpenChange={onOpenChange}
        onChanged={onChanged}
      />
    </Wrap>
  );
  return { onOpenChange, onChanged, user: userEvent.setup() };
}

describe('ChangeContentKindDialog', () => {
  it('閉じているときは何もマウントしない（候補も取らない）', () => {
    setup(subDetail, false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockApi.getPeopleSuggestions).not.toHaveBeenCalled();
  });

  it('開いたときは変える先が未選択で、「種類を変える」は押せない。ファイルの注記も出る', () => {
    setup();
    expect(screen.getByText('作品の種類を変える')).toBeInTheDocument();
    expect(screen.getByText('サブスクA · 作者 月影すみれ')).toBeInTheDocument();
    for (const r of screen.getAllByRole('radio'))
      expect(r).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('button', { name: '種類を変える' })).toBeDisabled();
    expect(screen.getByText('作品のファイルの置き場所は変わりません。')).toBeInTheDocument();
  });

  it('サブスク → 購入: 外れるものを見せ、作者を引き継いで送り、成功を知らせる', async () => {
    mockApi.changeContentKind.mockResolvedValue({ id: 5, platformType: 'purchase' });
    const { user, onChanged } = setup();
    await user.click(screen.getByRole('radio', { name: '購入' }));
    expect(screen.getByText('外れるもの')).toBeInTheDocument();
    expect(screen.getByText('「500円プラン」')).toBeInTheDocument();
    expect(screen.getByText('価格記録 1 件の「期限」と「プラン」')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '種類を変える' }));
    await waitFor(() =>
      expect(onChanged).toHaveBeenCalledWith({ id: 5, platformType: 'purchase' })
    );
    expect(mockApi.changeContentKind).toHaveBeenCalledWith(5, {
      to: 'purchase',
      owner: { author: { id: 10, name: '月影すみれ' } }
    });
  });

  it('購入（サークル）→ サブスク: 作者とサイトが未入力なら送らずにエラーを出す', async () => {
    const { user } = setup(circleDetail);
    await user.click(screen.getByRole('radio', { name: 'サブスク' }));
    expect(screen.queryByText('作者を入れてください')).not.toBeInTheDocument();
    expect(
      screen.getByText('パブリッシャー「クリムゾンサークル」は持ち主から外れます。')
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '種類を変える' }));
    expect(screen.getByText('作者を入れてください')).toBeInTheDocument();
    expect(mockApi.changeContentKind).not.toHaveBeenCalled();
    // プランは作者を確定するまで無効
    expect(screen.getByRole('combobox', { name: 'プラン' })).toBeDisabled();
  });

  it('サーバーのエラー文言を出し、ダイアログは開いたまま', async () => {
    mockApi.changeContentKind.mockRejectedValue(
      new Error('ゴミ箱にある作品は種類を変えられません')
    );
    const { user, onChanged, onOpenChange } = setup();
    await user.click(screen.getByRole('radio', { name: '購入' }));
    await user.click(screen.getByRole('button', { name: '種類を変える' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ゴミ箱にある作品は種類を変えられません'
    );
    expect(onChanged).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('送信中は押せず閉じられない', async () => {
    mockApi.changeContentKind.mockReturnValue(new Promise(() => {}));
    const { user, onOpenChange } = setup();
    await user.click(screen.getByRole('radio', { name: '購入' }));
    await user.click(screen.getByRole('button', { name: '種類を変える' }));
    expect(screen.getByRole('button', { name: '変更中…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(mockApi.changeContentKind).toHaveBeenCalledTimes(1);
  });

  it('キャンセルで閉じる', async () => {
    const { user, onOpenChange } = setup();
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
