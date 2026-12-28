import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailPriceRecordList } from './DetailPriceRecordList';
import { createMockPriceRecord } from '../../test-utils/mockContentDetail';

describe('DetailPriceRecordList', () => {
  it('0件では何も描かない', () => {
    const { container } = render(<DetailPriceRecordList records={[]} onRequestDelete={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('種別・金額・取得日・由来を出す', () => {
    render(
      <DetailPriceRecordList
        records={[createMockPriceRecord({ priceType: 'paid', price: '1320', currency: 'JPY' })]}
        onRequestDelete={vi.fn()}
      />
    );
    expect(screen.getByText('購入')).toBeInTheDocument();
    expect(screen.getByText('¥1,320')).toBeInTheDocument();
    expect(screen.getByText('2024/08/14')).toBeInTheDocument();
    expect(screen.getByText('手入力')).toBeInTheDocument();
  });

  it('採録から取り込んだ記録は由来が「採録から取り込み」', () => {
    render(
      <DetailPriceRecordList
        records={[createMockPriceRecord({ collected: { id: 1, title: 'RJ01234567' } })]}
        onRequestDelete={vi.fn()}
      />
    );
    expect(screen.getByText('採録から取り込み')).toBeInTheDocument();
  });

  it('金額 null は —', () => {
    render(
      <DetailPriceRecordList
        records={[createMockPriceRecord({ price: null })]}
        onRequestDelete={vi.fn()}
      />
    );
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('削除ボタンの aria-label にどの行か分かる情報が入る', () => {
    render(
      <DetailPriceRecordList
        records={[createMockPriceRecord({ priceType: 'list', price: '1980', currency: 'JPY' })]}
        onRequestDelete={vi.fn()}
      />
    );
    expect(
      screen.getByRole('button', { name: '定価 ¥1,980 · 2024/08/14 の記録を削除' })
    ).toBeInTheDocument();
  });

  it('削除ボタンのクリックで onRequestDelete がその record で呼ばれる', async () => {
    const user = userEvent.setup();
    const target = createMockPriceRecord({ id: 'p42' });
    const onRequestDelete = vi.fn();
    render(<DetailPriceRecordList records={[target]} onRequestDelete={onRequestDelete} />);

    await user.click(screen.getByRole('button', { name: /の記録を削除/ }));
    expect(onRequestDelete).toHaveBeenCalledWith(target);
  });
});
