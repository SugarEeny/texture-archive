import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorMappingField } from './CreatorMappingField';

function setup(over: Partial<React.ComponentProps<typeof CreatorMappingField>> = {}) {
  const onCreateCreator = vi.fn();
  const onSelect = vi.fn();
  render(
    <CreatorMappingField
      payeeName='おにはり'
      selected={{ id: 7, label: '鬼針草' }}
      tag='覚えた対応'
      candidates={[]}
      creators={[]}
      onSelect={onSelect}
      onCreateCreator={onCreateCreator}
      {...over}
    />
  );
  return { onCreateCreator, onSelect, user: userEvent.setup() };
}

describe('CreatorMappingField', () => {
  it('見出し「マスタのクリエイター」・常にセレクト（選択中の名前）・タグ・共通の注記', () => {
    setup();
    expect(screen.getByText('マスタのクリエイター')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'クリエイター' })).toHaveTextContent('鬼針草');
    expect(screen.getByText('覚えた対応')).toBeInTheDocument();
    expect(screen.getByText('決済・プラン・プロフィールに共通の対応。')).toBeInTheDocument();
  });

  it('選択済みでも「名前 + 変更」の形にならない（セレクトのまま）', () => {
    setup();
    expect(screen.queryByRole('button', { name: '変更' })).not.toBeInTheDocument();
  });

  it('未対応（候補なし）は「名前でクリエイターを作る」。押すと onCreateCreator', async () => {
    const { onCreateCreator, user } = setup({ selected: null, tag: '未対応' });
    await user.click(screen.getByRole('button', { name: '「おにはり」でクリエイターを作る' }));
    expect(onCreateCreator).toHaveBeenCalledTimes(1);
  });

  it('未対応（未選択）は欄を警告の枠で囲み、注記を「選ぶか作ると確定できます」に変える', () => {
    setup({ selected: null, tag: '未対応' });
    expect(screen.getByTestId('creator-mapping-field')).toHaveClass('border-warning');
    expect(
      screen.getByText('クリエイターが未対応です。選ぶか作ると確定できます。')
    ).toBeInTheDocument();
    expect(screen.queryByText('決済・プラン・プロフィールに共通の対応。')).not.toBeInTheDocument();
  });

  it('選択済みは枠を付けない', () => {
    setup();
    expect(screen.getByTestId('creator-mapping-field')).not.toHaveClass('border-warning');
  });

  it('disabled のとき、セレクトと作るリンクを操作できない', () => {
    setup({ disabled: true });
    expect(screen.getByRole('combobox', { name: 'クリエイター' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /クリエイターを作る/ })).toBeDisabled();
  });
});
