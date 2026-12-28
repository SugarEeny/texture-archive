import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControlsBar } from './VideoControlsBar';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality, VideoAudioTrack } from '../../../types/video';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

const audioTracks: VideoAudioTrack[] = [
  { index: 0, language: 'jpn', title: null, channels: 2, codec: null, isDefault: true },
  { index: 1, language: 'eng', title: null, channels: 2, codec: null, isDefault: false }
];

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
  compact: false,
  c: makeController(),
  fps: null,
  quality: 'original' as VideoQuality,
  qualities: ['original'] as VideoQuality[],
  onQuality: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn(),
  bookmarks: [],
  hasAnnotation: false,
  onOpenInfo: vi.fn(),
  fileChip: undefined,
  loop: makeLoop()
};

describe('VideoControlsBar — compact レイアウト（スマホ横画面）', () => {
  it('compact=true のとき「ギャラリー」チップが表示される', () => {
    const onOpen = vi.fn();
    render(<VideoControlsBar {...defaultProps} compact fileChip={{ onOpen }} />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
    expect(screen.getByText('ギャラリー')).toBeInTheDocument();
  });

  it('compact=true のときギャラリーチップクリックで fileChip.onOpen が呼ばれる', () => {
    const onOpen = vi.fn();
    render(<VideoControlsBar {...defaultProps} compact fileChip={{ onOpen }} />);
    fireEvent.click(screen.getByTitle('ギャラリーを開く'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('compact=true かつ fileChip 未指定のときギャラリーチップは表示されない', () => {
    render(<VideoControlsBar {...defaultProps} compact />);
    expect(screen.queryByTitle('ギャラリーを開く')).not.toBeInTheDocument();
    expect(screen.queryByText('ギャラリー')).not.toBeInTheDocument();
  });

  it('compact=true のときブックマーク追加ボタンが表示される', () => {
    render(<VideoControlsBar {...defaultProps} compact />);
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  it('compact=true のときブックマーク追加ボタンクリックで onOpenInfo が呼ばれる', () => {
    const onOpenInfo = vi.fn();
    render(<VideoControlsBar {...defaultProps} compact onOpenInfo={onOpenInfo} />);
    fireEvent.click(screen.getByTitle('ブックマークを追加（評価・タグ）'));
    expect(onOpenInfo).toHaveBeenCalledTimes(1);
  });

  it('compact=true かつ hasAnnotation=true のときブックマークボタンが primary 色になる', () => {
    render(<VideoControlsBar {...defaultProps} compact hasAnnotation />);
    const btn = screen.getByTitle('ブックマークを追加（評価・タグ）');
    expect(btn).toHaveClass('text-primary');
  });

  it('compact=true かつ hasAnnotation=false のときブックマークボタンは標準色', () => {
    render(<VideoControlsBar {...defaultProps} compact hasAnnotation={false} />);
    const btn = screen.getByTitle('ブックマークを追加（評価・タグ）');
    expect(btn).not.toHaveClass('text-primary');
  });

  it('compact=true でも audio が操作クラスタへ渡る（音声ボタンが出る）', () => {
    render(
      <VideoControlsBar
        {...defaultProps}
        compact
        audio={{ tracks: audioTracks, current: 0, onChange: vi.fn() }}
      />
    );
    expect(screen.getByTitle('音声')).toBeInTheDocument();
  });
});

describe('VideoControlsBar — 通常レイアウト（縦画面）', () => {
  it('compact=false のときもギャラリーチップが表示される', () => {
    const onOpen = vi.fn();
    render(<VideoControlsBar {...defaultProps} fileChip={{ onOpen }} />);
    expect(screen.getByTitle('ギャラリーを開く')).toBeInTheDocument();
  });

  it('compact=false のときもブックマーク追加ボタンが表示される', () => {
    render(<VideoControlsBar {...defaultProps} />);
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  it('compact=false でも audio が操作クラスタへ渡る（音声ボタンが出る）', () => {
    render(
      <VideoControlsBar
        {...defaultProps}
        audio={{ tracks: audioTracks, current: 0, onChange: vi.fn() }}
      />
    );
    expect(screen.getByTitle('音声')).toBeInTheDocument();
  });
});

describe('VideoControlsBar — A-B 区間リピート', () => {
  it('通常レイアウトの下段左端に A-B ボタンがあり、押すと loop.toggle が呼ばれる', () => {
    const loop = makeLoop();
    render(<VideoControlsBar {...defaultProps} loop={loop} />);
    fireEvent.click(screen.getByRole('button', { name: 'A 点を打つ' }));
    expect(loop.toggle).toHaveBeenCalledTimes(1);
  });

  it('off のときは通常レイアウトに3段目のループ編集行が出ない', () => {
    render(<VideoControlsBar {...defaultProps} loop={makeLoop(LOOP_OFF)} />);
    expect(screen.queryByRole('button', { name: '解除' })).not.toBeInTheDocument();
  });

  it('looping のとき通常レイアウトに3段目のループ編集行（A/B フィールド）が出る', () => {
    render(
      <VideoControlsBar
        {...defaultProps}
        loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
      />
    );
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
    expect(screen.getAllByText('A')).toHaveLength(1);
    expect(screen.getAllByText('B')).toHaveLength(1);
  });

  it('解除ボタンを押すと loop.clear が呼ばれる（以後ループ行が消える想定の状態になる）', () => {
    const loop = makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 });
    render(<VideoControlsBar {...defaultProps} loop={loop} />);
    fireEvent.click(screen.getByRole('button', { name: '解除' }));
    expect(loop.clear).toHaveBeenCalledTimes(1);
  });

  it('onOpenDetail を渡したときだけ「詳細調整」が出て、押すと呼ばれる（通常・compact とも）', () => {
    const looping = makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 });
    const { rerender } = render(<VideoControlsBar {...defaultProps} loop={looping} />);
    expect(screen.queryByRole('button', { name: '詳細調整' })).not.toBeInTheDocument();
    const onOpenDetail = vi.fn();
    rerender(<VideoControlsBar {...defaultProps} loop={looping} onOpenDetail={onOpenDetail} />);
    fireEvent.click(screen.getByRole('button', { name: '詳細調整' }));
    rerender(
      <VideoControlsBar {...defaultProps} compact loop={looping} onOpenDetail={onOpenDetail} />
    );
    fireEvent.click(screen.getByRole('button', { name: '詳細調整' }));
    expect(onOpenDetail).toHaveBeenCalledTimes(2);
  });

  it('compact レイアウトの off では簡略版ループ行が出ない', () => {
    render(<VideoControlsBar {...defaultProps} compact loop={makeLoop(LOOP_OFF)} />);
    expect(screen.queryByRole('button', { name: '解除' })).not.toBeInTheDocument();
  });

  it('compact レイアウトの looping では簡略版ループ行が出て、長さラベルは畳まれる', () => {
    render(
      <VideoControlsBar
        {...defaultProps}
        compact
        loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
      />
    );
    expect(screen.getByRole('button', { name: '解除' })).toBeInTheDocument();
    expect(screen.queryByText(/^長さ /)).not.toBeInTheDocument();
  });

  describe('「しおりとして保存」（第15段）', () => {
    it('onSaveBookmark 未指定では通常レイアウトに保存ボタンが出ない', () => {
      render(
        <VideoControlsBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
        />
      );
      expect(
        screen.queryByRole('button', { name: 'ブックマークとして保存' })
      ).not.toBeInTheDocument();
    });

    it('onSaveBookmark を渡すと通常レイアウトに保存ボタンが出て、押すと呼ばれる', () => {
      const onSaveBookmark = vi.fn();
      render(
        <VideoControlsBar
          {...defaultProps}
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
          onSaveBookmark={onSaveBookmark}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'ブックマークとして保存' }));
      expect(onSaveBookmark).toHaveBeenCalledTimes(1);
    });

    it('onSaveBookmark を渡すと compact レイアウトにも保存ボタンが出て、押すと呼ばれる', () => {
      const onSaveBookmark = vi.fn();
      render(
        <VideoControlsBar
          {...defaultProps}
          compact
          loop={makeLoop({ phase: 'looping', a: 10, b: 30, count: 0 })}
          onSaveBookmark={onSaveBookmark}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'ブックマークとして保存' }));
      expect(onSaveBookmark).toHaveBeenCalledTimes(1);
    });
  });
});
