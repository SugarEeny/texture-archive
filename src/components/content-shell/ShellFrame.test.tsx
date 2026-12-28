import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ShellFrame } from './ShellFrame';

describe('ShellFrame', () => {
  it('tabRow / left / right を出し、コンテナクエリの枠になる', () => {
    render(
      <ShellFrame
        tabRow={<div>行</div>}
        left={<div>左</div>}
        right={<div>右</div>}
        data-testid='frame'
      />
    );
    expect(screen.getByText('行')).toBeInTheDocument();
    expect(screen.getByTestId('frame')).toHaveClass('@container/shell');
  });

  it('左列は幅 288/384px で、狭い幅では隠す', () => {
    render(<ShellFrame tabRow={null} left={<div>左</div>} right={<div>右</div>} />);
    const col = screen.getByText('左').parentElement!;
    expect(col).toHaveClass('w-72', '@[768px]:w-96', '@max-[700px]:hidden');
  });

  it('narrow のタブ行は余白を持たない全幅（行自身が枠線を持つ）', () => {
    render(<ShellFrame tabRow={<div>行</div>} left={null} right={null} narrow />);
    const wrap = screen.getByText('行').parentElement!;
    expect(wrap).not.toHaveClass('px-3');
    expect(wrap).not.toHaveClass('hidden');
  });

  it('narrow でなければタブ行に余白がある', () => {
    render(<ShellFrame tabRow={<div>行</div>} left={null} right={null} />);
    expect(screen.getByText('行').parentElement).toHaveClass('px-3', 'pt-5');
  });
});
