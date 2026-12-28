import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

import { DetailInfoGrid } from './DetailInfoGrid';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../types/ui';

const paid = (over: Record<string, unknown> = {}) =>
  ({
    id: 'p1',
    priceType: 'paid',
    price: '1320',
    currency: 'JPY',
    baseAmount: null,
    baseCurrency: 'JPY',
    note: null,
    acquiredAt: '2024-08-14T00:00:00.000Z',
    expiresAt: null,
    subscriptionPlanName: null,
    ...over
  }) as never;

function renderGrid(over: Partial<ContentDetail> = {}) {
  const content = createMockContentDetail({
    seriesTitle: 'テストシリーズ',
    seriesId: 9,
    platformName: 'サンプルストアA',
    externalId: 'RJ01234567',
    url: 'https://example.com/item',
    ...over
  });
  return render(<DetailInfoGrid content={content} />);
}

describe('DetailInfoGrid', () => {
  it('シリーズ・プラットフォーム・外部作品ID・商品ページを出す', () => {
    renderGrid();
    expect(screen.getByText('テストシリーズ')).toBeInTheDocument();
    expect(screen.getByText('サンプルストアA')).toBeInTheDocument();
    expect(screen.getByText('RJ01234567')).toBeInTheDocument();
    expect(screen.getByText('商品ページ')).toBeInTheDocument();
  });

  // 見出し（チップ / 名前の下の1行 / 右上）が持つ。同じ値を2か所に出さない
  it('種別・年齢区分・レーベル・発売日・巻数・最終アクセスはここに出さない', () => {
    renderGrid({
      contentTypeName: '動画',
      maturityRatingLabel: 'R18',
      publisherName: 'テスト出版社',
      releaseDate: '2024-06-15T00:00:00.000Z',
      volNumber: 2,
      accessedAt: '2025-01-10T00:00:00.000Z'
    });
    for (const label of ['種別', '年齢区分', 'レーベル', '発売日', '巻数', '最終アクセス']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    }
  });

  it('シリーズは押すとその一覧へ飛ぶ', async () => {
    renderGrid();
    await userEvent.click(screen.getByRole('button', { name: 'テストシリーズ' }));
    expect(mockNavigate).toHaveBeenCalledWith('/series/9');
  });

  it('seriesId が無ければ押せない', () => {
    renderGrid({ seriesId: null });
    expect(screen.queryByRole('button', { name: 'テストシリーズ' })).not.toBeInTheDocument();
    expect(screen.getByText('テストシリーズ')).toBeInTheDocument();
  });

  it('商品ページは別タブで開く外部リンク', () => {
    renderGrid();
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://example.com/item');
    expect(link).toHaveAttribute('target', '_blank');
  });

  // 1行のためだけに4列のテーブルを出していたのをやめ、他の項目と同じ形へ揃えた
  describe('価格をセルへ畳む', () => {
    it('購入日と購入価格がセルとして並ぶ', () => {
      renderGrid({ priceRecords: [paid()] });
      expect(screen.getByText('購入日')).toBeInTheDocument();
      expect(screen.getByText('2024/08/14')).toBeInTheDocument();
      expect(screen.getByText('¥1,320')).toBeInTheDocument();
    });

    it('購入日は切り詰めない（折り返す）・他のセルは切り詰める', () => {
      renderGrid({ priceRecords: [paid()] });
      expect(screen.getByText('2024/08/14')).not.toHaveClass('truncate');
      expect(screen.getByText('¥1,320')).toHaveClass('truncate');
    });

    it('定価は購入価格の補足として添える', () => {
      renderGrid({
        priceRecords: [paid(), paid({ id: 'p2', priceType: 'list', price: '1650' })]
      });
      expect(screen.getByText('（定価 ¥1,650）')).toBeInTheDocument();
    });

    // 非 admin には priceRecords が空配列で返る（formatContentDetail の canSeePurchase）
    it('価格が無ければ購入のセルごと出ない', () => {
      renderGrid({ priceRecords: [] });
      expect(screen.queryByText('購入日')).not.toBeInTheDocument();
      expect(screen.queryByText('購入価格')).not.toBeInTheDocument();
    });
  });

  it('出せる項目が1つも無ければ見出しごと出さない', () => {
    renderGrid({
      seriesTitle: '',
      seriesId: null,
      platformName: '',
      externalId: '',
      url: '',
      priceRecords: []
    });
    expect(screen.queryByText('基本情報')).not.toBeInTheDocument();
  });

  // タブは広い画面では右カラム・狭い画面では全幅に置かれる
  it('列数はビューポートではなくカラム幅で決める', () => {
    const { container } = renderGrid();
    const grid = container.querySelector('.grid');
    const breakpoints = (grid?.className ?? '')
      .split(/\s+/)
      .filter((c) => c.includes(':') && c.includes('grid-cols'));
    expect(breakpoints.length).toBeGreaterThan(0);
    expect(breakpoints.every((c) => c.startsWith('@'))).toBe(true);
  });
});
