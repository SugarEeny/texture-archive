import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PayeeCreatorField } from './PayeeCreatorField';

function setup(over: Partial<React.ComponentProps<typeof PayeeCreatorField>> = {}) {
  const onCreateCreator = vi.fn();
  render(
    <PayeeCreatorField
      payeeName='サークルみかん'
      selected={null}
      tag='未対応'
      candidates={[]}
      creators={[]}
      onSelect={vi.fn()}
      onCreateCreator={onCreateCreator}
      {...over}
    />
  );
  return { onCreateCreator, user: userEvent.setup() };
}

describe('PayeeCreatorField', () => {
  it('見出し「クリエイター」とセレクトと状態タグを出す', () => {
    setup({ selected: { id: 1, label: 'サークルみかん' }, tag: '名前で一致' });
    expect(screen.getByText('クリエイター')).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveTextContent('サークルみかん');
    expect(screen.getByText('名前で一致')).toBeInTheDocument();
  });

  it.each(['覚えた対応', '名前で一致', '未対応'])('状態タグ「%s」をそのまま出す', (tag) => {
    setup({ tag });
    expect(screen.getByText(tag)).toBeInTheDocument();
  });

  it('未対応のときは「『名前』でクリエイターを作る」、押すと onCreateCreator', async () => {
    const { onCreateCreator, user } = setup();
    await user.click(
      screen.getByRole('button', { name: '「サークルみかん」でクリエイターを作る' })
    );
    expect(onCreateCreator).toHaveBeenCalledTimes(1);
  });

  it('未選択でも候補があるときは、名前では作らないので「クリエイターを作る」（押すと空のダイアログ側）', () => {
    setup({
      candidates: [
        { id: 1, name: 'A', distinguishingText: null, via: 'name' },
        { id: 2, name: 'B', distinguishingText: null, via: 'alias' }
      ]
    });
    expect(screen.getByRole('button', { name: 'クリエイターを作る' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /でクリエイターを作る/ })).not.toBeInTheDocument();
  });

  it('選択済みでも「クリエイターを作る」は出る（同名別人のとき）', async () => {
    const { onCreateCreator, user } = setup({
      selected: { id: 1, label: 'サークルみかん' },
      tag: '名前で一致'
    });
    await user.click(screen.getByRole('button', { name: 'クリエイターを作る' }));
    expect(onCreateCreator).toHaveBeenCalledTimes(1);
  });

  it('未選択のときは作るリンクを枠付きのボタンにして目立たせ、選択済みは文字リンクのまま', () => {
    const { unmount } = render(
      <PayeeCreatorField
        payeeName='サークルみかん'
        selected={null}
        tag='未対応'
        candidates={[]}
        creators={[]}
        onSelect={vi.fn()}
        onCreateCreator={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /クリエイターを作る/ })).toHaveAttribute(
      'data-variant',
      'outline'
    );
    unmount();
    setup({ selected: { id: 1, label: 'サークルみかん' }, tag: '名前で一致' });
    expect(screen.getByRole('button', { name: 'クリエイターを作る' })).not.toHaveAttribute(
      'data-variant'
    );
  });

  it('disabled のとき作るリンクも押せない', () => {
    setup({ disabled: true });
    expect(screen.getByRole('button', { name: /クリエイターを作る/ })).toBeDisabled();
  });

  it('onCreateCreator を渡さなければ作るリンクを出さない', () => {
    render(
      <PayeeCreatorField
        payeeName='サークルみかん'
        selected={null}
        tag='未対応'
        candidates={[]}
        creators={[]}
        onSelect={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /クリエイターを作る/ })).not.toBeInTheDocument();
  });

  it('label で見出しを差し替えられる', () => {
    setup({ label: 'マスタのクリエイター' });
    expect(screen.getByText('マスタのクリエイター')).toBeInTheDocument();
    expect(screen.queryByText('クリエイター')).not.toBeInTheDocument();
  });
});
