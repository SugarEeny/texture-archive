import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PayeeCreatorSelect } from './PayeeCreatorSelect';

const creators = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 100,
    name: `みかん${String(i).padStart(3, '0')}`,
    distinguishingText: null
  }));

const candidates = [
  { id: 1, name: 'サークルみかん', distinguishingText: null, via: 'name' as const },
  { id: 2, name: 'みかん工房', distinguishingText: '同人', via: 'alias' as const }
];

function setup(over: Partial<React.ComponentProps<typeof PayeeCreatorSelect>> = {}) {
  const onSelect = vi.fn();
  render(
    <PayeeCreatorSelect
      selected={null}
      candidates={[]}
      creators={[]}
      onSelect={onSelect}
      {...over}
    />
  );
  return { onSelect, user: userEvent.setup() };
}

describe('PayeeCreatorSelect', () => {
  it('選択中のクリエイターを表示名で出す', () => {
    setup({ selected: { id: 1, label: '山田太郎（声優）' } });
    expect(screen.getByRole('combobox', { name: 'クリエイター' })).toHaveTextContent(
      '山田太郎（声優）'
    );
  });

  it('未選択は「クリエイターを選ぶ」、候補があれば「選んでください」', () => {
    const { unmount } = render(
      <PayeeCreatorSelect selected={null} candidates={[]} creators={[]} onSelect={vi.fn()} />
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('クリエイターを選ぶ');
    unmount();
    render(
      <PayeeCreatorSelect
        selected={null}
        candidates={candidates}
        creators={[]}
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByRole('combobox')).toHaveTextContent('選んでください');
  });

  it('名前以外の候補は、その理由を出す', async () => {
    const base = { distinguishingText: null };
    const { user } = setup({
      candidates: [
        { ...base, id: 1, name: 'A', via: 'account' },
        { ...base, id: 2, name: 'B', via: 'link' },
        { ...base, id: 3, name: 'C', via: 'announcement' },
        { ...base, id: 4, name: 'D', via: 'at' }
      ]
    });
    await user.click(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Aプロフィールにリンク',
      'B同じリンク',
      'C告知を除いて一致',
      'D「@」の前が一致'
    ]);
  });

  it('開くと候補に「本名で一致 / 別名で一致」のタグが付き、押すと onSelect(id)', async () => {
    const { onSelect, user } = setup({ candidates });
    await user.click(screen.getByRole('combobox'));
    const options = screen.getAllByRole('option');
    expect(within(options[0]).getByText('本名で一致')).toBeInTheDocument();
    expect(within(options[1]).getByText('別名で一致')).toBeInTheDocument();
    expect(options[1]).toHaveTextContent('みかん工房（同人）');
    await user.click(options[1]);
    expect(onSelect).toHaveBeenCalledWith(2);
  });

  it('「他のクリエイターを検索…」で全クリエイターを名前で検索できる', async () => {
    const { onSelect, user } = setup({
      creators: [
        { id: 7, name: '佐藤花子', distinguishingText: null },
        { id: 8, name: '鈴木一郎', distinguishingText: null }
      ]
    });
    await user.click(screen.getByRole('combobox'));
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText('他のクリエイターを検索…'), '佐藤');
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    await user.click(options[0]);
    expect(onSelect).toHaveBeenCalledWith(7);
  });

  it('検索結果は 50 件まで', async () => {
    const { user } = setup({ creators: creators(60) });
    await user.click(screen.getByRole('combobox'));
    await user.type(screen.getByPlaceholderText('他のクリエイターを検索…'), 'みかん');
    expect(screen.getAllByRole('option')).toHaveLength(50);
  });

  it('一致が無ければ「見つかりません」', async () => {
    const { user } = setup({ creators: creators(3) });
    await user.click(screen.getByRole('combobox'));
    await user.type(screen.getByPlaceholderText('他のクリエイターを検索…'), 'zzz');
    expect(screen.getByText('見つかりません')).toBeInTheDocument();
  });

  it('disabled なら開けない', async () => {
    const { user } = setup({ disabled: true, candidates });
    await user.click(screen.getByRole('combobox'));
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });
});
