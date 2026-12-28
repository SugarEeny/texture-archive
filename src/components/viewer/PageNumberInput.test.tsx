import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PageNumberInput } from './PageNumberInput';

const defaultProps = {
  pageNumber: 5,
  totalPages: 100,
  onGoto: vi.fn()
};

describe('PageNumberInput', () => {
  it('通常状態: ページ番号と合計ページを表示', () => {
    render(<PageNumberInput {...defaultProps} />);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('/ 100')).toBeInTheDocument();
  });

  it('クリックで input が現れる', () => {
    render(<PageNumberInput {...defaultProps} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('spinbutton')).toBeInTheDocument();
  });

  it('Enter で onGoto が呼ばれ input が消える', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '30' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoto).toHaveBeenCalledWith(30);
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('blur で onGoto が呼ばれる', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '20' } });
    fireEvent.blur(input);
    expect(onGoto).toHaveBeenCalledWith(20);
  });

  it('Esc で onGoto は呼ばれず input が消える', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    fireEvent.keyDown(screen.getByRole('spinbutton'), { key: 'Escape' });
    expect(onGoto).not.toHaveBeenCalled();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('範囲外 (0以下) は 1 にクランプ', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoto).toHaveBeenCalledWith(1);
  });

  it('範囲外 (totalPages 超) は totalPages にクランプ', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '200' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoto).toHaveBeenCalledWith(100);
  });

  it('空文字の場合 onGoto は呼ばれない', () => {
    const onGoto = vi.fn();
    render(<PageNumberInput {...defaultProps} onGoto={onGoto} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGoto).not.toHaveBeenCalled();
  });

  it('通常状態の button は w-fit クラスを持ちクリック領域が最小化されている', () => {
    render(<PageNumberInput {...defaultProps} />);
    const btn = screen.getByRole('button');
    expect(btn.className).toContain('w-fit');
  });

  it('編集モードの input は p-0 m-0 でブラウザデフォルトを打ち消している', () => {
    render(<PageNumberInput {...defaultProps} />);
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton');
    expect(input.className).toContain('p-0');
    expect(input.className).toContain('m-0');
  });

  it('displayPages 省略時は pageNumber 単体を表示する（既存挙動維持）', () => {
    render(<PageNumberInput {...defaultProps} pageNumber={5} totalPages={100} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('displayPages=[2,3] のとき「2 - 3」を表示する', () => {
    render(<PageNumberInput {...defaultProps} displayPages={[2, 3]} />);
    expect(screen.getByText('2 - 3')).toBeInTheDocument();
    expect(screen.getByText('/ 100')).toBeInTheDocument();
  });

  it('displayPages=[3,2] のとき「3 - 2」を表示する（rtl順）', () => {
    render(<PageNumberInput {...defaultProps} displayPages={[3, 2]} />);
    expect(screen.getByText('3 - 2')).toBeInTheDocument();
  });

  it('displayPages=[2,3] でも編集 seed は pageNumber のまま', () => {
    const onGoto = vi.fn();
    render(
      <PageNumberInput {...defaultProps} pageNumber={2} displayPages={[2, 3]} onGoto={onGoto} />
    );
    fireEvent.click(screen.getByRole('button'));
    const input = screen.getByRole('spinbutton') as HTMLInputElement;
    expect(input.value).toBe('2');
  });
});
