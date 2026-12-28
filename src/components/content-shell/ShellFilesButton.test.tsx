import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShellFilesButton } from './ShellFilesButton';

describe('ShellFilesButton', () => {
  it('「ファイル」の文字で出て、押すと onClick が呼ばれる', async () => {
    const onClick = vi.fn();
    render(<ShellFilesButton onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('フォームの送信にならない（type=button）', () => {
    render(<ShellFilesButton onClick={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'ファイル' })).toHaveAttribute('type', 'button');
  });
});
