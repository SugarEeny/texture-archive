import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterMultiPills } from './FilterMultiPills';
import type { OptionView } from '@/utils/masterFilter/masterFilterLabels';

const options: OptionView[] = [
  { id: '1', label: 'イラスト', missing: false },
  { id: '2', label: '声優', missing: false },
  { id: '3', label: '原作', missing: false }
];

describe('FilterMultiPills', () => {
  it('候補それぞれを aria-pressed 付きのピルとして描画する', () => {
    render(
      <FilterMultiPills label='役割' options={options} selectedIds={['2']} onToggle={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: 'イラスト' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(screen.getByRole('button', { name: '声優' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('既定は含む側へ足す', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <FilterMultiPills label='役割' options={options} selectedIds={[]} onToggle={onToggle} />
    );
    await user.click(screen.getByRole('button', { name: 'イラスト' }));
    expect(onToggle).toHaveBeenCalledWith('1', 'include');
  });

  it('「除外」へ切り替えてから押すと除外側へ足す', async () => {
    const onToggle = vi.fn();
    const user = userEvent.setup();
    render(
      <FilterMultiPills label='役割' options={options} selectedIds={[]} onToggle={onToggle} />
    );
    await user.click(screen.getByRole('radio', { name: '除外' }));
    expect(screen.getByRole('radio', { name: '除外' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'イラスト' }));
    expect(onToggle).toHaveBeenCalledWith('1', 'exclude');
  });

  it('含むは「+」、除外は「−」の記号と、名前の「除外」で見分けられる', () => {
    render(
      <FilterMultiPills
        label='役割'
        options={options}
        selectedIds={['1']}
        excludedIds={['2']}
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: 'イラスト' })).toHaveTextContent('+イラスト');
    const excluded = screen.getByRole('button', { name: '声優（除外）' });
    expect(excluded).toHaveTextContent('−声優');
    expect(excluded).toHaveAttribute('aria-pressed', 'true');
  });

  it('OR / AND は onMatchAllChange を渡したときだけ出し、選ぶと真偽で伝える', async () => {
    const onMatchAllChange = vi.fn();
    const user = userEvent.setup();
    const props = { label: '役割', options, selectedIds: [], onToggle: vi.fn() };
    const { rerender } = render(<FilterMultiPills {...props} />);
    expect(screen.queryByRole('radio', { name: 'AND' })).not.toBeInTheDocument();
    rerender(<FilterMultiPills {...props} matchAll={false} onMatchAllChange={onMatchAllChange} />);
    expect(screen.getByRole('radio', { name: 'OR' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'AND' }));
    expect(onMatchAllChange).toHaveBeenCalledWith(true);
  });

  it('除外中の候補も検索語に当たらなくても出し続ける', async () => {
    const user = userEvent.setup();
    render(
      <FilterMultiPills
        label='役割'
        options={options}
        selectedIds={[]}
        excludedIds={['2']}
        onToggle={vi.fn()}
        searchable
      />
    );
    await user.type(screen.getByRole('textbox'), 'イラスト');
    expect(screen.getByRole('button', { name: '声優（除外）' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '原作' })).not.toBeInTheDocument();
  });

  it('missing なピルはアクセシブルな名前に「削除済み」が含まれる', () => {
    const withMissing: OptionView[] = [...options, { id: '99', label: '幽霊役', missing: true }];
    render(
      <FilterMultiPills
        label='役割'
        options={withMissing}
        selectedIds={['99']}
        onToggle={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /幽霊役.*削除済み/ })).toBeInTheDocument();
  });

  it('searchable のとき検索欄が表示され、入力すると候補が絞れる（大小文字を畳む）', async () => {
    const enOptions: OptionView[] = [
      { id: '1', label: 'DLsite', missing: false },
      { id: '2', label: 'Fantia', missing: false }
    ];
    const user = userEvent.setup();
    render(
      <FilterMultiPills
        label='プラットフォーム'
        options={enOptions}
        selectedIds={[]}
        onToggle={vi.fn()}
        searchable
      />
    );
    expect(screen.getByRole('button', { name: 'DLsite' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fantia' })).toBeInTheDocument();

    await user.type(screen.getByRole('textbox'), 'fan');
    expect(screen.queryByRole('button', { name: 'DLsite' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fantia' })).toBeInTheDocument();
  });

  it('ひらがなの検索語でカタカナの候補に当たる', async () => {
    const user = userEvent.setup();
    render(
      <FilterMultiPills
        label='役割'
        options={options}
        selectedIds={[]}
        onToggle={vi.fn()}
        searchable
      />
    );
    await user.type(screen.getByRole('textbox'), 'いらすと');
    expect(screen.getByRole('button', { name: 'イラスト' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '声優' })).not.toBeInTheDocument();
  });

  it('選択中の候補は検索語に当たらなくても出し続ける', async () => {
    const user = userEvent.setup();
    render(
      <FilterMultiPills
        label='役割'
        options={options}
        selectedIds={['2']}
        onToggle={vi.fn()}
        searchable
      />
    );
    await user.type(screen.getByRole('textbox'), 'イラスト');
    expect(screen.getByRole('button', { name: 'イラスト' })).toBeInTheDocument();
    // 選択中の「声優」は検索語「イラスト」に当たらないが表示され続ける
    expect(screen.getByRole('button', { name: '声優' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '原作' })).not.toBeInTheDocument();
  });

  it('searchable を指定しなければ検索欄は表示されない', () => {
    render(<FilterMultiPills label='役割' options={options} selectedIds={[]} onToggle={vi.fn()} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  describe('分類のタブ（groups）', () => {
    const grouped: OptionView[] = [
      { id: '1', label: '学校', missing: false, groupId: 'place' },
      { id: '2', label: '衣装', missing: false, groupId: 'kind' },
      { id: '9', label: '消えたタグ', missing: true }
    ];
    const groups = [
      { id: 'kind', label: '種類' },
      { id: 'place', label: '場所' }
    ];
    const renderGrouped = (props: Partial<Parameters<typeof FilterMultiPills>[0]> = {}) =>
      render(
        <FilterMultiPills
          label='親タグ'
          options={grouped}
          groups={groups}
          selectedIds={[]}
          onToggle={vi.fn()}
          searchable
          {...props}
        />
      );

    it('最初は「全て」で、タブを選ぶとその分類の候補だけになる', async () => {
      const user = userEvent.setup();
      renderGrouped();
      expect(screen.getByRole('button', { name: '学校' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /消えたタグ/ })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '種類' }));
      expect(screen.getByRole('button', { name: '衣装' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '学校' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /消えたタグ/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '全て' }));
      expect(screen.getByRole('button', { name: '学校' })).toBeInTheDocument();
    });

    it('選択中の候補も、別の分類のタブには出さない', async () => {
      const user = userEvent.setup();
      renderGrouped({ selectedIds: ['1'] });
      await user.click(screen.getByRole('button', { name: '種類' }));
      expect(screen.queryByRole('button', { name: '学校' })).not.toBeInTheDocument();
    });

    it('選んでいた分類が無くなったら「全て」に戻る', async () => {
      const user = userEvent.setup();
      const { rerender } = renderGrouped();
      await user.click(screen.getByRole('button', { name: '場所' }));
      rerender(
        <FilterMultiPills
          label='親タグ'
          options={[grouped[1]]}
          groups={[groups[0]]}
          selectedIds={[]}
          onToggle={vi.fn()}
          searchable
        />
      );
      expect(screen.getByRole('button', { name: '衣装' })).toBeInTheDocument();
    });

    it('分類が 1 つしかなければタブを出さない', () => {
      renderGrouped({ groups: [groups[0]] });
      expect(screen.queryByRole('button', { name: '全て' })).not.toBeInTheDocument();
    });
  });

  it('検索に当たる候補が無ければ、そのことを伝える', async () => {
    const user = userEvent.setup();
    render(
      <FilterMultiPills
        label='役割'
        options={options}
        selectedIds={[]}
        onToggle={vi.fn()}
        searchable
      />
    );
    await user.type(screen.getByRole('textbox'), 'zzz');
    expect(screen.getByText('見つかりません')).toBeInTheDocument();
  });
});
