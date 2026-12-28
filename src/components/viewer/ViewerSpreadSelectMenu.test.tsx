import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerSpreadSelectMenu } from './ViewerSpreadSelectMenu';

describe('ViewerSpreadSelectMenu', () => {
  it('displayPages の順に左右の項目が DOM に並ぶ', () => {
    render(
      <ViewerSpreadSelectMenu
        displayPages={[4, 5]}
        onSelect={vi.fn()}
        bookmarkedPages={new Set()}
      />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName('左のページ 4');
    expect(buttons[1]).toHaveAccessibleName('右のページ 5');
  });

  it('左の項目をクリックすると onSelect(4) が呼ばれる', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ViewerSpreadSelectMenu
        displayPages={[4, 5]}
        onSelect={onSelect}
        bookmarkedPages={new Set()}
      />
    );
    await user.click(screen.getByRole('button', { name: '左のページ 4' }));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('右の項目をクリックすると onSelect(5) が呼ばれる', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <ViewerSpreadSelectMenu
        displayPages={[4, 5]}
        onSelect={onSelect}
        bookmarkedPages={new Set()}
      />
    );
    await user.click(screen.getByRole('button', { name: '右のページ 5' }));
    expect(onSelect).toHaveBeenCalledWith(5);
  });

  it('しおりが付いているページにだけマークが出る', () => {
    render(
      <ViewerSpreadSelectMenu
        displayPages={[4, 5]}
        onSelect={vi.fn()}
        bookmarkedPages={new Set([4])}
      />
    );
    expect(screen.getByTestId('bookmark-badge-4')).toBeInTheDocument();
    expect(screen.queryByTestId('bookmark-badge-5')).not.toBeInTheDocument();
  });

  it('displayPages が 1 要素なら「このページ N」の項目が 1 つだけ出る', () => {
    render(
      <ViewerSpreadSelectMenu displayPages={[7]} onSelect={vi.fn()} bookmarkedPages={new Set()} />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAccessibleName('このページ 7');
  });

  it('aria-label で左の項目が name 指定で引ける', () => {
    render(
      <ViewerSpreadSelectMenu
        displayPages={[4, 5]}
        onSelect={vi.fn()}
        bookmarkedPages={new Set()}
      />
    );
    expect(screen.getByRole('button', { name: '左のページ 4' })).toBeInTheDocument();
  });
});
