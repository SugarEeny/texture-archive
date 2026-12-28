import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShellAddMenu } from './ShellAddMenu';

describe('ShellAddMenu', () => {
  it('開くと「差分を追加」「記事を追加」の 2 項目と説明が出る', async () => {
    render(<ShellAddMenu onAddVariant={vi.fn()} onAddArticle={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(screen.getByText('ファイルを持つ別版。フォームを持つ')).toBeInTheDocument();
    expect(screen.getByText('Markdown で書く文章（.md 1 件）')).toBeInTheDocument();
  });

  it('項目を選ぶと対応するコールバックが呼ばれる', async () => {
    const onAddVariant = vi.fn();
    const onAddArticle = vi.fn();
    render(<ShellAddMenu onAddVariant={onAddVariant} onAddArticle={onAddArticle} />);
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /差分を追加/ }));
    expect(onAddVariant).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /記事を追加/ }));
    expect(onAddArticle).toHaveBeenCalledTimes(1);
  });
});
