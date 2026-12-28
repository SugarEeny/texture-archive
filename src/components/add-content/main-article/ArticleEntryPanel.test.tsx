import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArticleEntryPanel } from './ArticleEntryPanel';

describe('ArticleEntryPanel', () => {
  it('ドロップの枠だけを出し、「または」の区切りと「記事を書く」ボタンは出さない', () => {
    render(<ArticleEntryPanel onFiles={vi.fn()} />);
    expect(screen.getByText('ファイルをここへドロップ')).toBeInTheDocument();
    expect(screen.getByText('ファイルを選ぶ')).toBeInTheDocument();
    expect(screen.queryByRole('separator')).toBeNull();
    expect(screen.queryByRole('button', { name: '記事を書く' })).toBeNull();
  });

  it('ドロップしたファイルを渡す', () => {
    const onFiles = vi.fn();
    render(<ArticleEntryPanel onFiles={onFiles} />);
    const file = new File(['x'], 'a.zip');
    fireEvent.drop(screen.getByText('ファイルをここへドロップ').parentElement!, {
      dataTransfer: { files: [file] }
    });
    expect(onFiles).toHaveBeenCalledTimes(1);
    expect(Array.from(onFiles.mock.calls[0][0])).toEqual([file]);
  });

  it('「ファイルを選ぶ」で選んだファイルを渡す', async () => {
    const onFiles = vi.fn();
    const { container } = render(<ArticleEntryPanel onFiles={onFiles} />);
    const file = new File(['x'], 'note.md');
    await userEvent.upload(container.querySelector('input[type=file]')!, file);
    expect(Array.from(onFiles.mock.calls[0][0])).toEqual([file]);
  });
});
