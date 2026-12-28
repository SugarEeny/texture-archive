import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ChoiceCardGroup } from './ChoiceCardGroup';

const options = [
  { value: 'ltr', label: '左→右' },
  { value: 'rtl', label: '右→左' }
];

describe('ChoiceCardGroup', () => {
  it('ラベル・選択肢・説明を表示する', async () => {
    await act(async () => {
      render(
        <ChoiceCardGroup
          label='向き'
          value='ltr'
          onChange={vi.fn()}
          options={options}
          description='補足テキスト'
        />
      );
    });
    expect(screen.getByText('向き')).toBeInTheDocument();
    expect(screen.getByText('左→右')).toBeInTheDocument();
    expect(screen.getByText('右→左')).toBeInTheDocument();
    expect(screen.getByText('補足テキスト')).toBeInTheDocument();
  });

  it('選択肢クリックで onChange(value) が呼ばれる', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ChoiceCardGroup label='向き' value='ltr' onChange={onChange} options={options} />);
    });
    await user.click(screen.getByText('右→左'));
    expect(onChange).toHaveBeenCalledWith('rtl');
  });

  it('disabled のとき各選択肢が無効化され disabledNote を表示する', async () => {
    await act(async () => {
      render(
        <ChoiceCardGroup
          label='向き'
          value='ltr'
          onChange={vi.fn()}
          options={options}
          disabled
          disabledNote='縦スクロールの場合利用できません'
        />
      );
    });
    expect(screen.getByRole('radio', { name: '左→右' })).toBeDisabled();
    expect(screen.getByText('縦スクロールの場合利用できません')).toBeInTheDocument();
  });

  // 一括反映のように見出しを eyebrow で別に出す画面では、行の見出しは要らない
  it('label を省略すると見出しを描かない', async () => {
    await act(async () => {
      render(<ChoiceCardGroup value='ltr' onChange={vi.fn()} options={options} />);
    });
    expect(screen.queryByText('向き')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '左→右' })).toBeInTheDocument();
  });
  // 3 択を 1 行に並べたい呼び出し側（ページ属性の単独表示）向け。Tailwind の JIT に拾わせるため
  // クラスは静的な対応表から出す
  it('columns={3} で sm 以上は 3 列になる', async () => {
    await act(async () => {
      render(
        <ChoiceCardGroup
          value='a'
          onChange={vi.fn()}
          columns={3}
          options={[
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
            { value: 'c', label: 'C' }
          ]}
        />
      );
    });
    expect(screen.getByRole('radiogroup')).toHaveClass('sm:grid-cols-3');
  });

  it('columns を省略すると従来どおり（2 択は 2 列、1 択は 1 列）', async () => {
    await act(async () => {
      render(<ChoiceCardGroup value='ltr' onChange={vi.fn()} options={options} />);
    });
    expect(screen.getByRole('radiogroup')).toHaveClass('sm:grid-cols-2');
  });
});
