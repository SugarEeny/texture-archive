import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ViewerThumbImage } from './ViewerThumbImage';

describe('ViewerThumbImage', () => {
  it('初期表示でスピナーが表示される', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト画像' />);
    expect(screen.getByTestId('thumb-spinner')).toBeInTheDocument();
    expect(screen.queryByTestId('thumb-error')).not.toBeInTheDocument();
  });

  it('load イベント後にスピナーが消える', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト画像' />);
    fireEvent.load(screen.getByRole('img'));
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('thumb-error')).not.toBeInTheDocument();
  });

  it('error イベント後はスピナーが消えエラーアイコンが表示される', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト画像' />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
    expect(screen.getByTestId('thumb-error')).toBeInTheDocument();
  });

  it('src と imgClassName が img 要素に反映される', () => {
    render(<ViewerThumbImage src='/foo.png' alt='テスト画像' imgClassName='object-cover' />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('/foo.png');
    expect(img).toHaveClass('object-cover');
  });

  it('spinnerSize と spinnerClassName が読み込み中の表示に適用される', () => {
    const { container } = render(
      <ViewerThumbImage
        src='/img.png'
        alt='テスト'
        spinnerSize={40}
        spinnerClassName='text-muted-foreground'
      />
    );
    const spinner = screen.getByTestId('thumb-spinner');
    expect(spinner.style.width).toBe('40px');
    expect(spinner).toHaveClass('text-muted-foreground');
    expect(container.querySelector('.text-on-art-fg\\/60')).toBeNull();
  });

  it('imgTestId が img 要素に転送される', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト' imgTestId='preview-image' />);
    expect(screen.getByTestId('preview-image')).toBeInTheDocument();
  });

  it('src 変更でスピナーが再表示され前の画像が残らない', () => {
    const { rerender } = render(<ViewerThumbImage src='/a.png' alt='テスト' />);
    // 最初の画像を読み込み完了させる
    act(() => {
      fireEvent.load(screen.getByRole('img'));
    });
    expect(screen.queryByTestId('thumb-spinner')).not.toBeInTheDocument();
    // src を変更 → スピナーが再出現すること
    rerender(<ViewerThumbImage src='/b.png' alt='テスト' />);
    expect(screen.getByTestId('thumb-spinner')).toBeInTheDocument();
  });

  it('読み込み中は img が invisible になり前の画像が隠れる', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト' />);
    const img = screen.getByRole('img');
    expect(img).toHaveClass('invisible');
    act(() => {
      fireEvent.load(img);
    });
    expect(img).not.toHaveClass('invisible');
  });

  it('img は draggable=false を持つ（ドラッグ中の画像ゴースト抑止）', () => {
    render(<ViewerThumbImage src='/img.png' alt='テスト' />);
    expect(screen.getByRole('img')).toHaveAttribute('draggable', 'false');
  });
});
