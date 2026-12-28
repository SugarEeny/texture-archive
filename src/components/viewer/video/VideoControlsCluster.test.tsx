import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoControlsCluster } from './VideoControlsCluster';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { VideoQuality, VideoAudioTrack } from '../../../types/video';

const track = (index: number, overrides: Partial<VideoAudioTrack> = {}): VideoAudioTrack => ({
  index,
  language: null,
  title: null,
  channels: null,
  codec: null,
  isDefault: false,
  ...overrides
});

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

const defaultProps = {
  c: makeController(),
  fps: null,
  quality: 'original' as VideoQuality,
  qualities: ['original'] as VideoQuality[],
  onQuality: vi.fn(),
  isFullscreen: false,
  onToggleFullscreen: vi.fn()
};

describe('VideoControlsCluster', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ミュートボタンが表示される', () => {
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.getByTitle('ミュート')).toBeInTheDocument();
  });

  it('全画面ボタンが表示される', () => {
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.getByTitle('全画面')).toBeInTheDocument();
  });

  it('全画面ボタンクリックで onToggleFullscreen が呼ばれる', () => {
    const fn = vi.fn();
    render(<VideoControlsCluster {...defaultProps} onToggleFullscreen={fn} />);
    fireEvent.click(screen.getByTitle('全画面'));
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('showFullscreen=false のとき全画面ボタンが非表示になる（iOS 想定）', () => {
    render(<VideoControlsCluster {...defaultProps} showFullscreen={false} />);
    expect(screen.queryByTitle('全画面')).toBeNull();
  });

  it('SP 時に音量スライダーを非表示にする', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    );
    Object.defineProperty(window, 'innerWidth', { value: 768, configurable: true, writable: true });
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.queryByLabelText('音量')).toBeNull();
  });

  it('className が root div に適用される', () => {
    const { container } = render(<VideoControlsCluster {...defaultProps} className='ml-auto' />);
    expect(container.firstChild).toHaveClass('ml-auto');
  });

  it('pip 未指定のとき PiP ボタンは表示されない', () => {
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.queryByTitle('ピクチャーインピクチャー')).toBeNull();
  });

  it('pip.supported=false のとき PiP ボタンは表示されない', () => {
    render(
      <VideoControlsCluster
        {...defaultProps}
        pip={{ supported: false, active: false, toggle: vi.fn() }}
      />
    );
    expect(screen.queryByTitle('ピクチャーインピクチャー')).toBeNull();
  });

  it('pip.supported=true のとき PiP ボタンが表示される', () => {
    render(
      <VideoControlsCluster
        {...defaultProps}
        pip={{ supported: true, active: false, toggle: vi.fn() }}
      />
    );
    expect(screen.getByTitle('ピクチャーインピクチャー')).toBeInTheDocument();
  });

  it('PiP ボタンクリックで pip.toggle が呼ばれる', () => {
    const toggle = vi.fn();
    render(
      <VideoControlsCluster {...defaultProps} pip={{ supported: true, active: false, toggle }} />
    );
    fireEvent.click(screen.getByTitle('ピクチャーインピクチャー'));
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('audio 未指定なら音声トラックボタンを描画しない', () => {
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.queryByTitle('音声')).toBeNull();
  });

  it('audio.tracks が 2 件以上なら音声トラックボタンを描画する', () => {
    render(
      <VideoControlsCluster
        {...defaultProps}
        audio={{
          tracks: [track(0, { language: 'jpn' }), track(1, { language: 'eng' })],
          current: 0,
          onChange: vi.fn()
        }}
      />
    );
    expect(screen.getByTitle('音声')).toBeInTheDocument();
  });

  it('音声トラックボタンは音量と速度の間に置かれる（DOM 順で検証）', () => {
    render(
      <VideoControlsCluster
        {...defaultProps}
        audio={{
          tracks: [track(0, { language: 'jpn' }), track(1, { language: 'eng' })],
          current: 0,
          onChange: vi.fn()
        }}
      />
    );
    const titled = Array.from(document.querySelectorAll('[title]')).map((el) =>
      el.getAttribute('title')
    );
    const muteIdx = titled.indexOf('ミュート');
    const audioIdx = titled.indexOf('音声');
    const speedIdx = titled.indexOf('再生速度');
    expect(muteIdx).toBeGreaterThanOrEqual(0);
    expect(audioIdx).toBeGreaterThan(muteIdx);
    expect(speedIdx).toBeGreaterThan(audioIdx);
  });

  it('onBackground を渡すと「バックグラウンド再生」ボタンを出し、狭い幅では隠す', () => {
    const onBackground = vi.fn();
    render(<VideoControlsCluster {...defaultProps} onBackground={onBackground} />);
    const btn = screen.getByTitle('バックグラウンド再生（音声のみ）');
    expect(btn).toHaveClass('max-md:hidden');
    fireEvent.click(btn);
    expect(onBackground).toHaveBeenCalled();
  });

  it('onBackground が無ければボタンを出さない', () => {
    render(<VideoControlsCluster {...defaultProps} />);
    expect(screen.queryByTitle('バックグラウンド再生（音声のみ）')).toBeNull();
  });
});
