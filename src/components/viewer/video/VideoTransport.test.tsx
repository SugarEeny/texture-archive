import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VideoTransport } from './VideoTransport';
import type { VideoController } from '../../../hooks/viewer/useVideoController';

function makeController(over: Partial<VideoController> = {}): VideoController {
  return {
    playing: false,
    currentTime: 2,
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

describe('VideoTransport', () => {
  it('fps が null ならフレーム番号(#)を表示しない', () => {
    render(<VideoTransport c={makeController()} fps={null} />);
    expect(screen.queryByText(/^#/)).toBeNull();
  });

  it('fps があればフレーム番号(#)を表示する', () => {
    render(<VideoTransport c={makeController({ currentTime: 2 })} fps={30} />);
    expect(screen.getByText('#60')).toBeInTheDocument();
  });

  it('ミュートボタンと音量スライダーを表示し、操作で toggleMute / setVolume を呼ぶ', () => {
    const toggleMute = vi.fn();
    const setVolume = vi.fn();
    render(<VideoTransport c={makeController({ toggleMute, setVolume })} fps={null} />);
    fireEvent.click(screen.getByTitle('ミュート'));
    expect(toggleMute).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('音量'), { target: { value: '0.5' } });
    expect(setVolume).toHaveBeenCalledWith(0.5);
  });

  it('再生/スキップ/コマ送りボタンは表示しない', () => {
    render(<VideoTransport c={makeController()} fps={30} />);
    for (const title of ['再生', '一時停止', '10秒戻す', '10秒進む', '1コマ戻す', '1コマ進む']) {
      expect(screen.queryByTitle(title)).toBeNull();
    }
  });

  it('sp=true のとき音量スライダーを非表示にし、ミュートボタンは表示する', () => {
    render(<VideoTransport c={makeController()} fps={null} sp={true} />);
    expect(screen.queryByLabelText('音量')).toBeNull();
    expect(screen.getByTitle('ミュート')).toBeInTheDocument();
  });

  it('sp=false (デフォルト) のとき音量スライダーを表示する', () => {
    render(<VideoTransport c={makeController()} fps={null} />);
    expect(screen.getByLabelText('音量')).toBeInTheDocument();
  });
});
