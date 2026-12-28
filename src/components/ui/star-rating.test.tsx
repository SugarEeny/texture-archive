import { render, screen, fireEvent } from '@testing-library/react';
import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { StarRating } from './star-rating';

function ControlledStarRating({ initialRating }: { initialRating: number | null }) {
  const [rating, setRating] = useState<number | null>(initialRating);
  return <StarRating rating={rating} onChange={setRating} allowClear />;
}

describe('StarRating - 表示', () => {
  it('rating=null のとき全ての星が空で表示される', () => {
    const { container } = render(<StarRating rating={null} />);
    const stars = container.querySelectorAll('.lucide-star');
    // fill-transparent クラスがある（未塗りつぶし）
    stars.forEach((star) => {
      expect(star.classList.contains('fill-primary')).toBe(false);
    });
  });

  it('rating=0 のとき全ての星が空で表示される', () => {
    const { container } = render(<StarRating rating={0} />);
    const stars = container.querySelectorAll('.lucide-star');
    stars.forEach((star) => {
      expect(star.classList.contains('fill-primary')).toBe(false);
    });
  });

  it('rating=3 のとき3つが塗りつぶされ2つが空になる', () => {
    const { container } = render(<StarRating rating={3} />);
    const stars = container.querySelectorAll('.lucide-star');
    const filled = Array.from(stars).filter((s) => s.classList.contains('fill-primary'));
    const empty = Array.from(stars).filter((s) => s.classList.contains('fill-transparent'));
    expect(filled).toHaveLength(3);
    expect(empty).toHaveLength(2);
  });

  it('readOnly=false のとき × ボタンが表示される', () => {
    render(<StarRating rating={null} readOnly={false} />);
    expect(screen.getByRole('button', { name: '未評価に戻す' })).toBeInTheDocument();
  });

  it('readOnly=true のとき × ボタンが表示されない', () => {
    render(<StarRating rating={null} readOnly={true} />);
    expect(screen.queryByRole('button', { name: '未評価に戻す' })).not.toBeInTheDocument();
  });
});

describe('StarRating - クリック操作', () => {
  it('星をクリックすると onChange(その星の数値) が呼ばれる', async () => {
    const onChange = vi.fn();
    const { container } = render(<StarRating rating={null} onChange={onChange} />);
    const stars = container.querySelectorAll('.lucide-star');

    await userEvent.click(stars[2]); // 3番目の星
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('allowClear=true で同じ星を再クリックすると onChange(0) が呼ばれる', async () => {
    const onChange = vi.fn();
    const { container } = render(<StarRating rating={3} onChange={onChange} allowClear={true} />);
    const stars = container.querySelectorAll('.lucide-star');

    await userEvent.click(stars[2]); // 3番目の星（rating=3 と同じ）
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it('× ボタンをクリックすると onChange(null) が呼ばれる', async () => {
    const onChange = vi.fn();
    render(<StarRating rating={3} onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: '未評価に戻す' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('readOnly=true では星クリックで onChange が呼ばれない', async () => {
    const onChange = vi.fn();
    const { container } = render(<StarRating rating={3} onChange={onChange} readOnly={true} />);
    const stars = container.querySelectorAll('.lucide-star');

    await userEvent.click(stars[0]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('クリック後に hover 状態がリセットされ薄い黄色の星が残らない（モバイルタッチ修正）', () => {
    // 実際の rating 状態を持つラッパーで再現: rating が 0 に変わったとき hover が残るとバグが顕在化
    const { container } = render(<ControlledStarRating initialRating={3} />);
    const stars = container.querySelectorAll('.lucide-star');
    const star3 = stars[2] as HTMLElement;

    // モバイルタッチを模倣: mouseenter は発火するが、クリック後に mouseLeave は発火しない
    fireEvent.mouseEnter(star3);
    fireEvent.click(star3); // allowClear → rating が 0 に変わる。hover が残ると薄いアクセントで塗られるバグ

    // hovered がリセットされていれば rating=0 で全星が fill-transparent になる
    stars.forEach((star) => {
      expect(star.classList.contains('fill-primary/45')).toBe(false);
    });
  });
});
