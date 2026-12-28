import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArticleDropWarning } from './ArticleDropWarning';

describe('ArticleDropWarning', () => {
  it('警告の文言と「<種類>の束へ」を出し、押すと setId を返す', async () => {
    const onJump = vi.fn();
    render(
      <ArticleDropWarning
        skipped={false}
        items={[
          { kind: 'audio', setId: 8, text: 'うち音声 1 件は取り込まれません（音声の束が OFF）' }
        ]}
        onJump={onJump}
      />
    );
    expect(screen.getByText(/音声の束が OFF/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '音声の束へ' }));
    expect(onJump).toHaveBeenCalledWith(8);
  });

  it('skipped は 1 行だけでボタンも警告も無い', () => {
    render(<ArticleDropWarning skipped items={[]} onJump={vi.fn()} />);
    expect(screen.getByText('記事本文は取り込みません')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('項目が無ければ何も描かない', () => {
    const { container } = render(
      <ArticleDropWarning skipped={false} items={[]} onJump={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
