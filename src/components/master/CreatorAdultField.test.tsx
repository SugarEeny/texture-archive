import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorAdultField } from './CreatorAdultField';

describe('CreatorAdultField', () => {
  it('radiogroup「成人向け」に 未設定 / なし / あり の 3 択を並べ、現在値が選ばれている', () => {
    render(<CreatorAdultField state={{ value: 'no', setValue: vi.fn() }} />);
    expect(screen.getByRole('radiogroup', { name: '成人向け' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual([
      '未設定',
      'なし',
      'あり'
    ]);
    expect(screen.getByRole('radio', { name: 'なし' })).toHaveAttribute('aria-checked', 'true');
  });

  it('説明文を 1 行出す', () => {
    render(<CreatorAdultField state={{ value: 'unset', setValue: vi.fn() }} />);
    expect(
      screen.getByText(
        '未設定のときだけ、取り込みで届いた値が入ります。「なし」にすると上書きされません。'
      )
    ).toBeInTheDocument();
  });

  it('選ぶと setValue が呼ばれる', async () => {
    const setValue = vi.fn();
    render(<CreatorAdultField state={{ value: 'unset', setValue }} />);
    await userEvent.setup().click(screen.getByRole('radio', { name: 'あり' }));
    expect(setValue).toHaveBeenCalledWith('yes');
  });
});
