import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControlsCompactBar } from './VideoControlsCompactBar';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality } from '../../../types/video';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

function makeController(over: Partial<VideoController> = {}): VideoController {
  return {
    playing: false,
    currentTime: 30,
    duration: 120,
    muted: false,
    volume: 1,
    rate: 1,
    buffering: false,
    seeking: false,
    intendPlay: true,
    togglePlay: vi.fn(),
    seek: vi.fn(),
    seekBy: vi.fn(),
    toggleMute: vi.fn(),
    setVolume: vi.fn(),
    setRate: vi.fn(),
    ...over
  };
}

function makeLoop(range: LoopRange = LOOP_OFF): UseLoopRangeResult {
  return {
    range,
    toggle: vi.fn(),
    startFromBookmark: vi.fn(),
    nudge: vi.fn(),
    clear: vi.fn(),
    noteWrap: vi.fn()
  };
}

const defaultProps = {
  visible: true,
  c: makeController(),
  displayTime: 30,
  fps: null,
  quality: 'original' as VideoQuality,
  qualities: ['original'] as VideoQuality[],
  onQuality: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn(),
  showFullscreen: true,
  bookmarks: [],
  hasAnnotation: false,
  onOpenInfo: vi.fn(),
  fileChip: undefined,
  showRotate: false,
  rotated: false,
  onToggleRotate: vi.fn(),
  loop: makeLoop(),
  stepLabel: '0.1 秒',
  onSeek: vi.fn(),
  onCommitSeek: vi.fn()
};

describe('VideoControlsCompactBar', () => {
  it('ギャラリーチップとブックマーク追加ボタンを表示する', () => {
    render(<VideoControlsCompactBar {...defaultProps} fileChip={{ onOpen: vi.fn() }} />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  describe('A-B 区間リピート', () => {
    it('A-B ボタンがブックマーク追加ボタンの左に表示される', () => {
      render(<VideoControlsCompactBar {...defaultProps} />);
      const abBtn = screen.getByRole('button', { name: 'A 点を打つ' });
      const bookmarkBtn = screen.getByTitle('ブックマークを追加（評価・タグ）');
      // 同じ親（右側クラスタ）の中で A-B ボタンが先（= 左）に来ることを DOM 順で確認する
      const siblings = Array.from(abBtn.parentElement?.children ?? []);
      expect(siblings.indexOf(abBtn)).toBeLessThan(siblings.indexOf(bookmarkBtn));
    });

    it('押すと loop.toggle が呼ばれる', () => {
      const loop = makeLoop();
      render(<VideoControlsCompactBar {...defaultProps} loop={loop} />);
      fireEvent.click(screen.getByRole('button', { name: 'A 点を打つ' }));
      expect(loop.toggle).toHaveBeenCalledTimes(1);
    });

    it('off / armed / looping で見た目（aria-label と状態色）が変わる', () => {
      const { rerender } = render(
        <VideoControlsCompactBar {...defaultProps} loop={makeLoop(LOOP_OFF)} />
      );
      expect(screen.getByRole('button', { name: 'A 点を打つ' })).not.toHaveClass('bg-primary-soft');

      rerender(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'armed', a: 10, b: null, count: 0 })}
        />
      );
      expect(screen.getByRole('button', { name: 'B 点を打つ' })).toHaveClass('border-warning');

      rerender(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
        />
      );
      expect(screen.getByRole('button', { name: 'ループを解除' })).toHaveClass('bg-primary-soft');
    });

    it('looping で onOpenDetail があれば「詳細調整」がアイコンのみで出て、押すと呼ばれる', () => {
      const onOpenDetail = vi.fn();
      render(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
          onOpenDetail={onOpenDetail}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: '詳細調整' }));
      expect(onOpenDetail).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('詳細調整')).not.toBeInTheDocument();
    });

    it('「A-B」の文字は出さずアイコンのみになる（compact）', () => {
      render(<VideoControlsCompactBar {...defaultProps} />);
      expect(screen.queryByText('A-B')).not.toBeInTheDocument();
    });

    it('off のときは簡略版ループ編集行が出ない', () => {
      render(<VideoControlsCompactBar {...defaultProps} loop={makeLoop(LOOP_OFF)} />);
      expect(screen.queryByRole('button', { name: '解除' })).not.toBeInTheDocument();
    });

    it('looping のときは簡略版ループ編集行（解除ボタン）が出る', () => {
      render(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
        />
      );
      expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
    });

    it('onSaveBookmark 未指定では保存ボタンが出ない（第15段）', () => {
      render(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
        />
      );
      expect(
        screen.queryByRole('button', { name: 'ブックマークとして保存' })
      ).not.toBeInTheDocument();
    });

    it('onSaveBookmark を渡すと保存ボタンが出て、押すと呼ばれる（第15段）', () => {
      const onSaveBookmark = vi.fn();
      render(
        <VideoControlsCompactBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
          onSaveBookmark={onSaveBookmark}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'ブックマークとして保存' }));
      expect(onSaveBookmark).toHaveBeenCalledTimes(1);
    });
  });
});
