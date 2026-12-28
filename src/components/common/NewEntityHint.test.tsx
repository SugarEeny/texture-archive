import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NewEntityHint } from './NewEntityHint';

describe('NewEntityHint: 新規作成になることを伝えるラベル', () => {
  it('show=true で文言が読める状態で出る', () => {
    render(<NewEntityHint show />);
    const hint = screen.getByTestId('new-entity-hint');
    expect(hint).toHaveTextContent('(新規作成)');
    expect(hint.className).not.toContain('invisible');
  });

  it('show=false でも要素は残す（消すとラベル行の高さが変わって下が跳ねる）', () => {
    render(<NewEntityHint show={false} />);
    const hint = screen.getByTestId('new-entity-hint');
    expect(hint).toBeInTheDocument();
    expect(hint.className).toContain('invisible');
  });

  it('色は意味色の success（生のパレット色へ戻さない）', () => {
    render(<NewEntityHint show />);
    const hint = screen.getByTestId('new-entity-hint');
    expect(hint.className).toContain('text-success');
    expect(hint.className).not.toMatch(/green-\d/);
  });
});
