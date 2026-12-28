import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagAdultField } from './TagAdultField';

describe('TagAdultField', () => {
  it('radiogroup「成人向け」に なし / あり の 2 択を並べ、現在値が選ばれている', () => {
    render(<TagAdultField value={true} onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup', { name: '成人向け' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['なし', 'あり']);
    expect(screen.getByRole('radio', { name: 'あり' })).toHaveAttribute('aria-checked', 'true');
  });

  it('説明文を 1 行出す', () => {
    render(<TagAdultField value={false} onChange={vi.fn()} />);
    expect(
      screen.getByText('あり にすると、R18 の作品を見られないユーザーにはこのタグが表示されません')
    ).toBeInTheDocument();
  });

  it('選ぶと onChange が真偽値で呼ばれる', async () => {
    const onChange = vi.fn();
    render(<TagAdultField value={false} onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole('radio', { name: 'あり' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
