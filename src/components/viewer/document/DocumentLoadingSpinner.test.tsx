import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DocumentLoadingSpinner } from './DocumentLoadingSpinner';

describe('DocumentLoadingSpinner', () => {
  it('読み込み中の表示を出す', () => {
    const { container } = render(<DocumentLoadingSpinner />);
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeTruthy();
  });

  it('label 省略時はテキストを表示しない', () => {
    const { container } = render(<DocumentLoadingSpinner />);
    expect(container.textContent).toBe('');
  });

  it('label 指定時はその文言を表示する', () => {
    render(<DocumentLoadingSpinner label='本文を読み込み中...' />);
    expect(screen.getByText('本文を読み込み中...')).toBeInTheDocument();
  });
});
