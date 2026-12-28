import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoQualityMenu } from './VideoQualityMenu';
import type { VideoQuality } from '../../../types/video';

const qualities: VideoQuality[] = ['original', '720p', '480p'];

describe('VideoQualityMenu', () => {
  it('qualities が空なら何も描画しない', () => {
    const { container } = render(
      <VideoQualityMenu quality='original' qualities={[]} onChange={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('現在の画質ラベルを表示する', () => {
    render(<VideoQualityMenu quality='original' qualities={qualities} onChange={vi.fn()} />);
    expect(screen.getByTitle('画質')).toHaveTextContent('原画質');
  });

  it('クリックで画質選択肢が表示される', async () => {
    const user = userEvent.setup();
    render(<VideoQualityMenu quality='original' qualities={qualities} onChange={vi.fn()} />);
    await user.click(screen.getByTitle('画質'));
    expect(screen.getByText('720p')).toBeInTheDocument();
    expect(screen.getByText('480p')).toBeInTheDocument();
  });

  it('sp=true のとき画質ラベルを非表示にし、アイコンのみにする', () => {
    render(
      <VideoQualityMenu quality='original' qualities={qualities} onChange={vi.fn()} sp={true} />
    );
    expect(screen.getByTitle('画質').textContent).not.toContain('原画質');
  });

  it('sp=false (デフォルト) のとき画質ラベルを表示する', () => {
    render(<VideoQualityMenu quality='original' qualities={qualities} onChange={vi.fn()} />);
    expect(screen.getByTitle('画質')).toHaveTextContent('原画質');
  });

  it('画質選択で onChange が呼ばれる', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<VideoQualityMenu quality='original' qualities={qualities} onChange={onChange} />);
    await user.click(screen.getByTitle('画質'));
    await user.click(screen.getByText('720p'));
    expect(onChange).toHaveBeenCalledWith('720p');
  });
});
