import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../services/api', () => ({
  api: { deletePriceRecord: vi.fn() }
}));

import { api } from '../../services/api';
import { DetailOverviewTab } from './DetailOverviewTab';
import { createMockContentDetail, createMockPriceRecord } from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';

const mockDeletePriceRecord = vi.mocked(api.deletePriceRecord);

// DetailCreatorList が useNavigate を使うため Router でラップする
function renderTab(over: Partial<ContentDetail> = {}) {
  return render(
    <MemoryRouter>
      <DetailOverviewTab content={createMockContentDetail(over)} />
    </MemoryRouter>
  );
}

const creator = { id: 1, name: '山田太郎', roleId: 'illust', roleName: 'イラスト' };
const tag = { id: 1, name: 'SF', category: 'ジャンル', primaryParentTitle: null };
const paid = createMockPriceRecord({
  id: '1',
  price: '2980',
  acquiredAt: '2024-02-20T00:00:00.000Z'
});

beforeEach(() => {
  vi.clearAllMocks();
  mockDeletePriceRecord.mockResolvedValue(undefined);
});

describe('DetailOverviewTab: 基本情報・人・タグ', () => {
  it('クリエイターがいればクレジットが出る', () => {
    renderTab({ creatorList: [creator] });
    expect(screen.getByText('クレジット')).toBeInTheDocument();
    expect(screen.getByText('山田太郎')).toBeInTheDocument();
  });

  it('クリエイターが空ならクレジットは出ない', () => {
    renderTab({ tags: [tag] });
    expect(screen.queryByText('クレジット')).not.toBeInTheDocument();
  });

  it('タグがあれば出る', () => {
    renderTab({ tags: [tag] });
    expect(screen.getByText('SF')).toBeInTheDocument();
  });

  // 要約（基本情報のセル）と実体（価格記録の一覧）の2か所に出る（承認済み案 A）
  it('購入記録は基本情報のセルと価格記録の一覧の両方に出る', () => {
    renderTab({ priceRecords: [paid] });
    expect(screen.getByText('購入価格')).toBeInTheDocument();
    expect(screen.getByText('価格記録')).toBeInTheDocument();
    // 要約のセルと一覧の行で同じ金額が2回出る（案 A の意図。片方だけになっていないこと）
    expect(screen.getAllByText('¥2,980')).toHaveLength(2);
  });

  it('価格記録が無ければ一覧ごと出ない', () => {
    renderTab({ creatorList: [creator] });
    expect(screen.queryByText('価格記録')).not.toBeInTheDocument();
  });

  // 非 admin には priceRecords が空配列で返る（formatContentDetail の canSeePurchase）
  it('購入記録が無ければ購入のセルごと出ない', () => {
    renderTab({ creatorList: [creator] });
    expect(screen.queryByText('購入価格')).not.toBeInTheDocument();
  });

  // レールが作品そのもの（サムネ・操作・進捗）に絞られたので、ここが基本情報を持つ
  it('基本情報はこのタブが持つ', () => {
    renderTab({ platformName: 'サンプルストアA' });
    expect(screen.getByText('基本情報')).toBeInTheDocument();
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
  });

  it('出せるものが何も無ければ、その旨を出す', () => {
    renderTab({ platformName: '', seriesTitle: '', externalId: '', url: '' });
    expect(screen.getByText('表示できる情報がありません')).toBeInTheDocument();
  });
});

describe('DetailOverviewTab: 価格記録の削除', () => {
  async function deleteFirstRecord(over: Partial<ContentDetail> = {}) {
    const user = userEvent.setup();
    renderTab({ priceRecords: [paid], platformName: 'サンプルストアA', ...over });
    await user.click(screen.getByRole('button', { name: /の記録を削除$/ }));
    await user.click(await screen.findByRole('button', { name: '削除する' }));
    return user;
  }

  it('削除すると一覧と基本情報のセルが同時に消える', async () => {
    await deleteFirstRecord();

    await waitFor(() => expect(screen.queryByText('価格記録')).not.toBeInTheDocument());
    expect(mockDeletePriceRecord).toHaveBeenCalledWith(1, '1');
    // 案 A は同じ値を2か所に出すので、片方だけ残らないことを固定する
    expect(screen.queryByText('購入価格')).not.toBeInTheDocument();
    expect(screen.queryAllByText('¥2,980')).toHaveLength(0);
  });

  it('最後の1件を消して他に出すものが無ければ、その旨へ落ちる', async () => {
    await deleteFirstRecord({ platformName: '', seriesTitle: '', externalId: '', url: '' });
    expect(await screen.findByText('表示できる情報がありません')).toBeInTheDocument();
  });

  it('失敗したら帯で知らせ、記録は消えない', async () => {
    mockDeletePriceRecord.mockRejectedValue(new Error('消せませんでした'));
    await deleteFirstRecord();

    expect(await screen.findByText('消せませんでした')).toBeInTheDocument();
    expect(screen.getByText('価格記録')).toBeInTheDocument();
    expect(screen.getAllByText('¥2,980')).toHaveLength(2);
  });

  it('キャンセルでは何も消さない', async () => {
    const user = userEvent.setup();
    renderTab({ priceRecords: [paid] });
    await user.click(screen.getByRole('button', { name: /の記録を削除$/ }));
    await user.click(await screen.findByRole('button', { name: 'キャンセル' }));

    expect(mockDeletePriceRecord).not.toHaveBeenCalled();
    expect(screen.getByText('価格記録')).toBeInTheDocument();
  });
});
