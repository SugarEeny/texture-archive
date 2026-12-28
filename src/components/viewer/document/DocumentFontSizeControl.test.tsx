import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  DocumentFontSizeControl,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN
} from './DocumentFontSizeControl';

describe('DocumentFontSizeControl', () => {
  it('現在の文字サイズを px 表記で表示する', () => {
    render(<DocumentFontSizeControl fontSize={17} onChange={vi.fn()} />);
    expect(screen.getByText('17px')).toBeInTheDocument();
  });

  it('＋ / − で 1px ずつ変更する', () => {
    const onChange = vi.fn();
    render(<DocumentFontSizeControl fontSize={17} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('文字を大きく'));
    expect(onChange).toHaveBeenCalledWith(18);
    fireEvent.click(screen.getByTitle('文字を小さく'));
    expect(onChange).toHaveBeenCalledWith(16);
  });

  it('下限では − を、上限では ＋ を無効化する', () => {
    const { rerender } = render(
      <DocumentFontSizeControl fontSize={FONT_SIZE_MIN} onChange={vi.fn()} />
    );
    expect(screen.getByTitle('文字を小さく')).toBeDisabled();
    expect(screen.getByTitle('文字を大きく')).not.toBeDisabled();

    rerender(<DocumentFontSizeControl fontSize={FONT_SIZE_MAX} onChange={vi.fn()} />);
    expect(screen.getByTitle('文字を大きく')).toBeDisabled();
    expect(screen.getByTitle('文字を小さく')).not.toBeDisabled();
  });

  it('中央のラベルからプリセットを選べる', () => {
    const onChange = vi.fn();
    render(<DocumentFontSizeControl fontSize={17} onChange={onChange} />);
    fireEvent.click(screen.getByTitle('文字サイズを選択'));
    fireEvent.click(screen.getByRole('button', { name: '24px' }));
    expect(onChange).toHaveBeenCalledWith(24);
  });
});
