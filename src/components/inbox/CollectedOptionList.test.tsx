import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedOptionList } from './CollectedOptionList';

const WITH_COUNT = [
  { value: 'all', label: 'すべて', count: 26 },
  { value: 'unlinked', label: '未紐付け', count: 21 }
];
const NO_COUNT = [
  { value: 'a', label: '採録が新しい順' },
  { value: 'b', label: '題名順' }
];

describe('CollectedOptionList', () => {
  it('radiogroup に aria-label が付き、選択中だけ aria-checked=true', () => {
    render(
      <CollectedOptionList
        value='unlinked'
        options={WITH_COUNT}
        onChange={vi.fn()}
        aria-label='状態'
      />
    );
    expect(screen.getByRole('radiogroup', { name: '状態' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /未紐付け/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /すべて/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('count があれば件数バッジを出し、行を押すと onChange に value が渡る', async () => {
    const onChange = vi.fn();
    render(
      <CollectedOptionList
        value='unlinked'
        options={WITH_COUNT}
        onChange={onChange}
        aria-label='状態'
      />
    );
    expect(screen.getByText('26')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('radio', { name: /すべて/ }));
    expect(onChange).toHaveBeenCalledWith('all');
  });

  it('count が無い場合は選択中の行だけチェックアイコンを出す', () => {
    const { container } = render(
      <CollectedOptionList value='a' options={NO_COUNT} onChange={vi.fn()} aria-label='並び順' />
    );
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    expect(
      screen.getByRole('radio', { name: '採録が新しい順' }).querySelector('svg')
    ).not.toBeNull();
  });
});
