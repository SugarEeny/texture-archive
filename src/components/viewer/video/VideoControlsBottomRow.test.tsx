import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControlsBottomRow } from './VideoControlsBottomRow';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality } from '../../../types/video';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

function makeController(over: Partial<VideoController> = {}): VideoController {
  return {
    playing: false,
    currentTime: 0,
    duration: 100,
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
  c: makeController(),
  fps: null,
  quality: 'original' as VideoQuality,
  qualities: ['original'] as VideoQuality[],
  onQuality: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn(),
  loop: makeLoop()
};

describe('VideoControlsBottomRow', () => {
  it('ブックマーク一覧ボタンは存在しない（チップに統合済み）', () => {
    render(<VideoControlsBottomRow {...defaultProps} />);
    expect(screen.queryByText('ブックマーク一覧')).not.toBeInTheDocument();
  });

  it('音量（ミュート）ボタンが表示される', () => {
    render(<VideoControlsBottomRow {...defaultProps} />);
    expect(screen.getByTitle('ミュート')).toBeInTheDocument();
  });

  it('全画面ボタンが表示される', () => {
    render(<VideoControlsBottomRow {...defaultProps} />);
    expect(screen.getByTitle('全画面')).toBeInTheDocument();
  });

  it('全画面ボタンクリックで onToggleFullscreen が呼ばれる', () => {
    const onToggleFullscreen = vi.fn();
    render(<VideoControlsBottomRow {...defaultProps} onToggleFullscreen={onToggleFullscreen} />);
    fireEvent.click(screen.getByTitle('全画面'));
    expect(onToggleFullscreen).toHaveBeenCalledTimes(1);
  });

  describe('SP（タッチ端末・幅<1024）のとき', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('音量スライダーを非表示にする', () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockReturnValue({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn()
        })
      );
      Object.defineProperty(window, 'innerWidth', {
        value: 768,
        configurable: true,
        writable: true
      });
      render(<VideoControlsBottomRow {...defaultProps} />);
      expect(screen.queryByLabelText('音量')).toBeNull();
    });

    it('ミュートボタンは SP でも表示する', () => {
      vi.stubGlobal(
        'matchMedia',
        vi.fn().mockReturnValue({
          matches: true,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn()
        })
      );
      Object.defineProperty(window, 'innerWidth', {
        value: 768,
        configurable: true,
        writable: true
      });
      render(<VideoControlsBottomRow {...defaultProps} />);
      expect(screen.getByTitle('ミュート')).toBeInTheDocument();
    });
  });

  describe('A-B 区間リピート', () => {
    it('A-B ボタンが左端に表示され、押すと loop.toggle が呼ばれる', () => {
      const loop = makeLoop();
      const { container } = render(<VideoControlsBottomRow {...defaultProps} loop={loop} />);
      const first = container.firstElementChild?.firstElementChild;
      expect(first).toHaveAttribute('aria-label', 'A 点を打つ');
      fireEvent.click(screen.getByRole('button', { name: 'A 点を打つ' }));
      expect(loop.toggle).toHaveBeenCalledTimes(1);
    });

    it('既存の操作クラスタ（全画面等）は A-B ボタンを足しても右寄せのまま', () => {
      render(<VideoControlsBottomRow {...defaultProps} />);
      const fullscreenBtn = screen.getByTitle('全画面');
      // 操作クラスタの外枠に ml-auto が付いたままであることを確認する
      expect(fullscreenBtn.closest('.ml-auto')).not.toBeNull();
    });
  });
});
