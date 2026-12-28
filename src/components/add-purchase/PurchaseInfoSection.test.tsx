import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { PurchaseInfoSection } from './PurchaseInfoSection';
import type { CreatePriceRecordInput } from '../../services/api';

describe('PurchaseInfoSection', () => {
  it('「購入情報」の見出しが表示される', () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    expect(screen.getByText('購入情報')).toBeInTheDocument();
  });

  // shadcn Select は Radix の combobox。選択肢は開くまで DOM に無い
  it('「決済通貨」セレクトが JPY/USD の選択肢を持つ', async () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    const select = screen.getByRole('combobox', { name: /決済通貨/ });
    expect(select).toHaveTextContent('JPY');
    await userEvent.click(select);
    expect(screen.getByRole('option', { name: 'JPY' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'USD' })).toBeInTheDocument();
  });

  it('「購入価格」と「定価」の金額入力欄が表示される', () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    expect(screen.getByLabelText('購入価格')).toBeInTheDocument();
    expect(screen.getByLabelText('定価')).toBeInTheDocument();
  });

  it('「メモ」と「購入日」の入力欄が表示される', () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    expect(screen.getByLabelText('メモ')).toBeInTheDocument();
    expect(screen.getByLabelText('購入日')).toBeInTheDocument();
  });

  it('決済通貨が JPY のとき円換算入力欄は disabled', () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    const baseAmountInputs = screen.getAllByLabelText('円換算');
    baseAmountInputs.forEach((input) => {
      expect(input).toBeDisabled();
    });
  });

  it('決済通貨を USD に変更すると円換算入力欄が enabled になる', async () => {
    render(<PurchaseInfoSection onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole('combobox', { name: /決済通貨/ }));
    await userEvent.click(screen.getByRole('option', { name: 'USD' }));
    const baseAmountInputs = screen.getAllByLabelText('円換算');
    baseAmountInputs.forEach((input) => {
      expect(input).not.toBeDisabled();
    });
  });

  it('購入価格を入力すると onChange が paid レコードで呼ばれる', () => {
    const onChange = vi.fn();
    render(<PurchaseInfoSection onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '880' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining<CreatePriceRecordInput>([
        expect.objectContaining({ priceType: 'paid', price: 880 })
      ])
    );
  });

  it('定価を入力すると onChange が list レコードで呼ばれる', () => {
    const onChange = vi.fn();
    render(<PurchaseInfoSection onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('定価'), { target: { value: '1200' } });
    expect(onChange).toHaveBeenCalledWith(
      expect.arrayContaining<CreatePriceRecordInput>([
        expect.objectContaining({ priceType: 'list', price: 1200 })
      ])
    );
  });

  it('購入価格・定価ともに入力すると onChange が 2 件のレコードで呼ばれる', () => {
    const onChange = vi.fn();
    render(<PurchaseInfoSection onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '880' } });
    fireEvent.change(screen.getByLabelText('定価'), { target: { value: '1200' } });
    const lastCall = onChange.mock.calls[
      onChange.mock.calls.length - 1
    ][0] as CreatePriceRecordInput[];
    expect(lastCall).toHaveLength(2);
    expect(lastCall.some((r) => r.priceType === 'paid')).toBe(true);
    expect(lastCall.some((r) => r.priceType === 'list')).toBe(true);
  });

  it('初回マウント時は onChange が呼ばれない', () => {
    const onChange = vi.fn();
    render(<PurchaseInfoSection onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
  });

  // 採録の定価を流し込む口。ローカル state なので props から一度だけ写す
  describe('preset', () => {
    it('preset で定価と通貨が入り、onChange に list レコードが載る', () => {
      const onChange = vi.fn();
      render(
        <PurchaseInfoSection
          onChange={onChange}
          preset={{ key: 1, listPrice: '1320', currency: 'USD' }}
        />
      );
      expect(screen.getByLabelText('定価')).toHaveValue(1320);
      expect(screen.getByRole('combobox', { name: /決済通貨/ })).toHaveTextContent('USD');
      expect(onChange).toHaveBeenLastCalledWith([
        expect.objectContaining({ priceType: 'list', price: 1320, currency: 'USD' })
      ]);
    });

    // 同じ key のまま再レンダーされても、人が打ち直した値を上書きしない
    it('同じ key の再レンダーでは上書きせず、key が変わったときだけ写す', () => {
      const preset = { key: 1, listPrice: '1320', currency: 'JPY' as const };
      const { rerender } = render(<PurchaseInfoSection onChange={vi.fn()} preset={preset} />);
      fireEvent.change(screen.getByLabelText('定価'), { target: { value: '980' } });

      rerender(<PurchaseInfoSection onChange={vi.fn()} preset={{ ...preset }} />);
      expect(screen.getByLabelText('定価')).toHaveValue(980);

      rerender(
        <PurchaseInfoSection
          onChange={vi.fn()}
          preset={{ key: 2, listPrice: '2200', currency: 'JPY' }}
        />
      );
      expect(screen.getByLabelText('定価')).toHaveValue(2200);
    });
  });

  describe('購入日', () => {
    it('時刻が空なら日付だけを送る（時刻不明）', () => {
      const onChange = vi.fn();
      render(<PurchaseInfoSection onChange={onChange} />);
      fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '880' } });
      fireEvent.change(screen.getByLabelText('購入日'), { target: { value: '2024-12-01' } });
      const last = onChange.mock.calls.at(-1)?.[0] as CreatePriceRecordInput[];
      expect(last).toContainEqual(expect.objectContaining({ acquiredAt: '2024-12-01' }));
    });

    // 旧フォームは「YYYY-MM-DD HH:mm」を送り、サーバの TZ で解釈されて日付がずれていた
    it('時刻があれば UTC の ISO で送る', () => {
      const onChange = vi.fn();
      render(<PurchaseInfoSection onChange={onChange} />);
      fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '880' } });
      fireEvent.change(screen.getByLabelText('購入日'), { target: { value: '2024-12-01' } });
      fireEvent.change(screen.getByLabelText('購入日の時刻'), { target: { value: '23:30' } });
      const last = onChange.mock.calls.at(-1)?.[0] as CreatePriceRecordInput[];
      const sent = last.find((r) => r.priceType === 'paid')?.acquiredAt;
      expect(sent).toMatch(/Z$/);
      expect(new Date(sent!).getTime()).toBe(new Date(2024, 11, 1, 23, 30).getTime());
    });

    it('時刻の細かさを選べる', () => {
      render(<PurchaseInfoSection onChange={vi.fn()} />);
      expect(screen.getByRole('combobox', { name: '時刻の細かさ' })).toHaveTextContent('分');
    });
  });

  // 採録の購入から流し込む購入価格。**記録されるのは欄に入っている値そのもの**
  // （投函も attach も作品の金額を書かない）ので、案内は出所を伝える1行だけ
  describe('preset（採録の購入）', () => {
    const fromPurchase = {
      key: 1,
      currency: 'JPY' as const,
      listPrice: '1320',
      paidPrice: '1188',
      acquiredAt: '2026-03-01 13:24',
      fromPurchase: { purchasedAtLabel: '2026/03/01' }
    };

    it('購入価格と購入日が流し込まれる', () => {
      render(<PurchaseInfoSection onChange={vi.fn()} preset={fromPurchase} />);
      expect(screen.getByLabelText('購入価格')).toHaveValue(1188);
      expect(screen.getByLabelText('購入日')).toHaveValue('2026-03-01');
    });

    it('流し込まれた金額をそのまま onChange に載せる', () => {
      const onChange = vi.fn();
      render(<PurchaseInfoSection onChange={onChange} preset={fromPurchase} />);
      fireEvent.change(screen.getByLabelText('メモ'), { target: { value: '再計算' } });
      const last = onChange.mock.calls.at(-1)?.[0] as CreatePriceRecordInput[];
      expect(last).toContainEqual(expect.objectContaining({ priceType: 'paid', price: 1188 }));
    });

    it('書き換えるとその金額で載る', () => {
      const onChange = vi.fn();
      render(<PurchaseInfoSection onChange={onChange} preset={fromPurchase} />);
      fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '1000' } });
      const last = onChange.mock.calls.at(-1)?.[0] as CreatePriceRecordInput[];
      expect(last).toContainEqual(expect.objectContaining({ priceType: 'paid', price: 1000 }));
    });

    // 空にしたら記録されない（かつては attach が購入の金額で書いていた）
    it('欄を空にすると paid を載せない', () => {
      const onChange = vi.fn();
      render(<PurchaseInfoSection onChange={onChange} preset={fromPurchase} />);
      fireEvent.change(screen.getByLabelText('購入価格'), { target: { value: '' } });
      const last = onChange.mock.calls.at(-1)?.[0] as CreatePriceRecordInput[];
      expect(last.some((r) => r.priceType === 'paid')).toBe(false);
    });

    it('値の出所を欄の下に添える', () => {
      render(<PurchaseInfoSection onChange={vi.fn()} preset={fromPurchase} />);
      expect(screen.getByText('採録の購入履歴（2026/03/01）の支払額です')).toBeInTheDocument();
    });

    it('購入由来でない preset では案内を出さない', () => {
      render(
        <PurchaseInfoSection
          onChange={vi.fn()}
          preset={{ key: 2, currency: 'JPY', listPrice: '1320' }}
        />
      );
      expect(screen.queryByText(/採録の購入履歴/)).not.toBeInTheDocument();
    });
  });
});
