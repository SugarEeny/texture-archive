import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoSeekRow } from './VideoSeekRow';
import type { LoopRange } from '../../../utils/loopRange';

const defaultProps = {
  currentTime: 30,
  duration: 120,
  bookmarks: [],
  onSeek: vi.fn(),
  onCommitSeek: vi.fn()
};

describe('VideoSeekRow', () => {
  it('シークスライダーが描画される', () => {
    render(<VideoSeekRow {...defaultProps} />);
    // shadcn Slider は role="slider" で描画される
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('duration=0 でもエラーにならない', () => {
    expect(() => render(<VideoSeekRow {...defaultProps} duration={0} />)).not.toThrow();
  });

  it('ホバー時に指カーソルになるクラスを付与する', () => {
    render(<VideoSeekRow {...defaultProps} />);
    // cursor は継承プロパティなので Root への付与でトラック/つまみ両方に効く
    expect(document.querySelector('[data-slot=slider]')).toHaveClass('cursor-pointer');
  });

  it('見た目を変えずにクリック判定だけ広げるクラス（padding + 相殺マージン）を付与する', () => {
    render(<VideoSeekRow {...defaultProps} />);
    // padding だけだとパネルの高さが伸びるため、負マージンと対で入っていることを保証する
    expect(document.querySelector('[data-slot=slider]')).toHaveClass('py-2', '-my-2');
  });

  describe('A-B オーバーレイ', () => {
    const looping: LoopRange = { phase: 'looping', a: 10, b: 30, count: 0 };
    const armed: LoopRange = { phase: 'armed', a: 10, b: null, count: 0 };

    it('looping 中は帯（A-B 区間）が出る', () => {
      render(<VideoSeekRow {...defaultProps} loopRange={looping} />);
      expect(document.querySelector('.bg-primary.h-3')).toBeInTheDocument();
    });

    it('armed のときは縦線とラベルが出る', () => {
      render(<VideoSeekRow {...defaultProps} loopRange={armed} />);
      expect(screen.getByText(/^A \d/)).toBeInTheDocument();
    });

    it('phase=off（既定）では帯・ラベルが増えず、上余白(pt-6)も付かない', () => {
      const { container } = render(<VideoSeekRow {...defaultProps} />);
      expect(document.querySelector('.bg-primary.h-3')).not.toBeInTheDocument();
      expect(screen.queryByText(/^A \d/)).not.toBeInTheDocument();
      expect(container.firstElementChild).not.toHaveClass('pt-6');
    });

    it('looping 中は上余白(pt-6)が付く', () => {
      const { container } = render(<VideoSeekRow {...defaultProps} loopRange={looping} />);
      expect(container.firstElementChild).toHaveClass('pt-6');
    });
  });
});
