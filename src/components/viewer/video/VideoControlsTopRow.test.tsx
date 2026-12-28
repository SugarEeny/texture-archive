import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControlsTopRow } from './VideoControlsTopRow';
import type { LoopRange } from '../../../utils/loopRange';

const defaultProps = {
  currentTime: 30,
  duration: 120,
  bookmarks: [],
  onSeek: vi.fn(),
  onCommitSeek: vi.fn(),
  hasAnnotation: false,
  onOpenInfo: vi.fn()
};

describe('VideoControlsTopRow', () => {
  it('現在時刻と総時間を表示する', () => {
    render(<VideoControlsTopRow {...defaultProps} currentTime={65} duration={130} />);
    expect(screen.getByText('1:05')).toBeInTheDocument();
    expect(screen.getByText('/ 2:10')).toBeInTheDocument();
  });

  it('ブックマークを追加ボタンのラベルテキストは表示されない（iconOnly）', () => {
    render(<VideoControlsTopRow {...defaultProps} />);
    expect(screen.queryByText('ブックマークを追加')).not.toBeInTheDocument();
  });

  it('ブックマークを追加ボタンの title が「ブックマークを追加（評価・タグ）」になっている', () => {
    render(<VideoControlsTopRow {...defaultProps} />);
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  it('ブックマークを追加ボタンクリックで onOpenInfo が呼ばれる', () => {
    const onOpenInfo = vi.fn();
    render(<VideoControlsTopRow {...defaultProps} onOpenInfo={onOpenInfo} />);
    fireEvent.click(screen.getByTitle('ブックマークを追加（評価・タグ）'));
    expect(onOpenInfo).toHaveBeenCalledTimes(1);
  });

  it('hasAnnotation=true のときブックマークを追加ボタンが primary 色になる', () => {
    render(<VideoControlsTopRow {...defaultProps} hasAnnotation={true} />);
    const btn = screen.getByTitle('ブックマークを追加（評価・タグ）');
    expect(btn).toHaveClass('text-primary');
  });

  it('hasAnnotation=false のときブックマークを追加ボタンは標準色', () => {
    render(<VideoControlsTopRow {...defaultProps} hasAnnotation={false} />);
    const btn = screen.getByTitle('ブックマークを追加（評価・タグ）');
    expect(btn).not.toHaveClass('text-primary');
  });

  it('fileChip を渡すと「ギャラリー」チップが表示される', () => {
    render(<VideoControlsTopRow {...defaultProps} fileChip={{ onOpen: vi.fn() }} />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('fileChip を渡さないとチップが表示されない', () => {
    render(<VideoControlsTopRow {...defaultProps} />);
    expect(screen.queryByTitle('ギャラリーを開く')).not.toBeInTheDocument();
  });

  describe('A-B オーバーレイ（loopRange の VideoSeekRow への転送）', () => {
    it('loopRange 未指定では帯・ラベルが増えない（既定 LOOP_OFF）', () => {
      render(<VideoControlsTopRow {...defaultProps} />);
      expect(document.querySelector('.bg-primary.h-3')).not.toBeInTheDocument();
    });

    it('looping な loopRange を渡すとシークバーに帯が出る', () => {
      const looping: LoopRange = { phase: 'looping', a: 10, b: 30, count: 0 };
      render(<VideoControlsTopRow {...defaultProps} loopRange={looping} />);
      expect(document.querySelector('.bg-primary.h-3')).toBeInTheDocument();
    });

    it('armed な loopRange を渡すと A の縦線ラベルが出る', () => {
      const armed: LoopRange = { phase: 'armed', a: 10, b: null, count: 0 };
      render(<VideoControlsTopRow {...defaultProps} loopRange={armed} />);
      expect(screen.getByText(/^A \d/)).toBeInTheDocument();
    });
  });
});
