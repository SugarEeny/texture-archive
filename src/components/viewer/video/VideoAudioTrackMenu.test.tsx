import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoAudioTrackMenu } from './VideoAudioTrackMenu';
import type { VideoAudioTrack } from '../../../types/video';

const track = (index: number, overrides: Partial<VideoAudioTrack> = {}): VideoAudioTrack => ({
  index,
  language: null,
  title: null,
  channels: null,
  codec: null,
  isDefault: false,
  ...overrides
});

const tracks: VideoAudioTrack[] = [
  track(0, { language: 'jpn', channels: 2 }),
  track(1, { language: 'eng', channels: 6 })
];

describe('VideoAudioTrackMenu', () => {
  it('tracks が 0 件なら何も描画しない', () => {
    const { container } = render(
      <VideoAudioTrackMenu tracks={[]} current={null} onChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('tracks が 1 件でも何も描画しない（単音声の動画では操作バーが現状と変わらない）', () => {
    const { container } = render(
      <VideoAudioTrackMenu
        tracks={[track(0, { language: 'jpn' })]}
        current={0}
        onChange={vi.fn()}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('tracks が 2 件以上ならトリガーを描画する', () => {
    render(<VideoAudioTrackMenu tracks={tracks} current={0} onChange={vi.fn()} />);
    expect(screen.getByTitle('音声')).toBeInTheDocument();
  });

  it('トリガーに現在トラックのラベルを表示する', () => {
    render(<VideoAudioTrackMenu tracks={tracks} current={1} onChange={vi.fn()} />);
    expect(screen.getByTitle('音声')).toHaveTextContent('英語');
  });

  it('クリックで全トラックが一覧される（ラベルとチャンネル表記）', async () => {
    // トリガー自身にも現在トラックのラベルが出るため、重複を避けて current=null で開く
    const user = userEvent.setup();
    render(<VideoAudioTrackMenu tracks={tracks} current={null} onChange={vi.fn()} />);
    await user.click(screen.getByTitle('音声'));
    expect(screen.getByText('日本語')).toBeInTheDocument();
    expect(screen.getByText('英語')).toBeInTheDocument();
    expect(screen.getByText('ステレオ')).toBeInTheDocument();
    expect(screen.getByText('5.1ch')).toBeInTheDocument();
  });

  it('選択で onChange(index) が呼ばれる', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<VideoAudioTrackMenu tracks={tracks} current={0} onChange={onChange} />);
    await user.click(screen.getByTitle('音声'));
    await user.click(screen.getByText('英語'));
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('選択中の項目に text-primary が付く', async () => {
    const user = userEvent.setup();
    render(<VideoAudioTrackMenu tracks={tracks} current={1} onChange={vi.fn()} />);
    await user.click(screen.getByTitle('音声'));
    const selected = screen.getAllByText('英語').at(-1);
    expect(selected?.closest('button')).toHaveClass('text-primary');
  });

  it('sp=true のときラベルを隠しアイコンのみにする', () => {
    render(<VideoAudioTrackMenu tracks={tracks} current={0} onChange={vi.fn()} sp={true} />);
    expect(screen.getByTitle('音声').textContent).not.toContain('日本語');
  });

  it('同じ言語のトラックが並ぶ時は番号付きのラベルで一覧される', async () => {
    const user = userEvent.setup();
    const dup: VideoAudioTrack[] = [track(0, { language: 'jpn' }), track(1, { language: 'jpn' })];
    render(<VideoAudioTrackMenu tracks={dup} current={null} onChange={vi.fn()} />);
    await user.click(screen.getByTitle('音声'));
    expect(screen.getByText('日本語 1')).toBeInTheDocument();
    expect(screen.getByText('日本語 2')).toBeInTheDocument();
  });

  it('current が見つからない時はトリガーに「音声」を表示する', () => {
    render(<VideoAudioTrackMenu tracks={tracks} current={null} onChange={vi.fn()} />);
    expect(screen.getByTitle('音声')).toHaveTextContent('音声');
  });
});
