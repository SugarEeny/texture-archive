import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyFieldsPanel } from './ApplyFieldsPanel';
import { ALL_FIELDS } from '../../../services/api/inboxApplyApi';

function setup(fields: typeof ALL_FIELDS = ALL_FIELDS) {
  const onFieldsChange = vi.fn();
  render(<ApplyFieldsPanel fields={fields} onFieldsChange={onFieldsChange} />);
  return { onFieldsChange, user: userEvent.setup() };
}

describe('ApplyFieldsPanel', () => {
  it('基本情報は親と子の2段で、既定は全部 ON（8 / 8）', () => {
    setup();
    expect(screen.getByRole('checkbox', { name: '基本情報' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '題名' })).toBeChecked();
    expect(screen.getByText('8 / 8')).toBeInTheDocument();
  });

  it('親を外すと基本情報の子が全部外れる（他の項目は触らない）', async () => {
    const { onFieldsChange, user } = setup();
    await user.click(screen.getByRole('checkbox', { name: '基本情報' }));
    expect(onFieldsChange).toHaveBeenCalledWith(
      expect.objectContaining({ title: false, url: false, maturityRating: false, tags: true })
    );
  });

  // 一部だけ選ばれている状態を「全部 ON」に見せると、押したときの動きが読めない
  it('子が一部だけ ON なら親は中間状態で、件数もそれに応じて出す', () => {
    setup({ ...ALL_FIELDS, title: false });
    expect(screen.getByRole('checkbox', { name: '基本情報' })).toHaveAttribute(
      'data-state',
      'indeterminate'
    );
    expect(screen.getByText('7 / 8')).toBeInTheDocument();
  });

  it('子を1つ外すとその項目だけ落ちる（CheckCard 全体のクリックで反転する）', async () => {
    const { onFieldsChange, user } = setup();
    await user.click(screen.getByRole('checkbox', { name: 'タグ' }));
    expect(onFieldsChange).toHaveBeenCalledWith(expect.objectContaining({ tags: false }));
  });

  it('タグ・クレジットは「追加のみ」、金額は「購入価格・定価」の note を添える', () => {
    setup();
    expect(screen.getAllByText('追加のみ')).toHaveLength(2);
    expect(screen.getByText('購入価格・定価')).toBeInTheDocument();
  });

  // この画面は複数プラットフォームの採録を一括反映するため種別が混ざる → 中立語（表の定数参照）
  it('日付欄は種別の混ざる画面向けの中立語「リリース日」でラベルする', () => {
    setup();
    expect(screen.getByRole('checkbox', { name: 'リリース日' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: '発売日' })).not.toBeInTheDocument();
  });
});
