import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SquareThumb } from './SquareThumb';

describe('SquareThumb: 縦長横長を切らずに収める', () => {
  it('画像は object-contain で収める（cover で絵を切らない）', () => {
    render(<SquareThumb src='https://example.com/tall.jpg' alt='縦長の表紙' />);
    const img = screen.getByAltText('縦長の表紙');
    expect(img.className).toContain('object-contain');
    expect(img.className).not.toContain('object-cover');
  });

  it('箱は常に正方形（中身の比率に左右されない）', () => {
    render(<SquareThumb src='https://example.com/wide.jpg' alt='横長' />);
    expect(screen.getByTestId('square-thumb').className).toContain('aspect-square');
  });

  it('src が無ければ種別プレースホルダーを出す', () => {
    render(<SquareThumb alt='サムネ無し' contentTypeId='manga' />);
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'サムネ無し' })).not.toBeInTheDocument();
  });

  it('fallback があれば src が無い時は種別プレースホルダーの代わりにそれを出す', () => {
    render(<SquareThumb alt='音声' fallback={<span data-testid='fb'>♪</span>} />);
    expect(screen.getByTestId('fb')).toBeInTheDocument();
    expect(screen.queryByTestId('content-type-placeholder')).not.toBeInTheDocument();
  });

  it('src があれば fallback は出さない', () => {
    render(
      <SquareThumb src='https://example.com/a.jpg' alt='a' fallback={<span data-testid='fb' />} />
    );
    expect(screen.queryByTestId('fb')).not.toBeInTheDocument();
  });

  it('読み込み失敗を呼び出し側へ伝える', () => {
    const onImgError = vi.fn();
    render(
      <SquareThumb src='https://example.com/broken.jpg' alt='壊れた' onImgError={onImgError} />
    );
    screen.getByAltText('壊れた').dispatchEvent(new Event('error'));
    expect(onImgError).toHaveBeenCalled();
  });
});

describe('SquareThumb: 重ねるものは「絵」ではなく「箱」の縁に付く', () => {
  it('topLeft / topRight / bottom をそれぞれのスロットへ置く', () => {
    render(
      <SquareThumb
        src='https://example.com/a.jpg'
        alt='a'
        topLeft={<span>MANGA</span>}
        topRight={<span>star</span>}
        bottom={<span>progress</span>}
      />
    );
    const box = screen.getByTestId('square-thumb');
    expect(screen.getByText('MANGA').parentElement?.className).toContain('top-1.5');
    expect(screen.getByText('MANGA').parentElement?.className).toContain('left-1.5');
    expect(screen.getByText('star').parentElement?.className).toContain('right-1.5');
    // 進捗は下端いっぱいに敷く（絵の幅ではなく箱の幅に一致させる）
    const bottomSlot = screen.getByText('progress').parentElement;
    expect(bottomSlot?.className).toContain('bottom-0');
    expect(bottomSlot?.className).toContain('left-0');
    expect(bottomSlot?.className).toContain('right-0');
    expect(box).toContainElement(bottomSlot);
  });

  it('スロット未指定なら要素ごと出さない', () => {
    render(<SquareThumb src='https://example.com/a.jpg' alt='a' />);
    expect(screen.getByTestId('square-thumb').children).toHaveLength(1);
  });
});

describe('SquareThumb: 選択枠', () => {
  it('選択中は枠を内側に描く（余白ゼロでも隣に踏まれない）', () => {
    render(<SquareThumb src='https://example.com/a.jpg' alt='a' selected />);
    const box = screen.getByTestId('square-thumb');
    expect(box.className).toContain('-outline-offset-2');
    expect(box.className).toContain('outline-primary');
  });

  it('非選択時は選択枠のクラスを持たない', () => {
    render(<SquareThumb src='https://example.com/a.jpg' alt='a' />);
    expect(screen.getByTestId('square-thumb').className).not.toContain('outline-primary');
  });
});
