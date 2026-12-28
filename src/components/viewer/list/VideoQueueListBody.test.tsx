import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoQueueListBody } from './VideoQueueListBody';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../../test-utils/mockAudioQueue';

describe('VideoQueueListBody', () => {
  it('キューの行を出す', () => {
    const queue = [
      createMockAudioQueueItem(1, 0, { kind: 'video', contentTitle: '動画A' }),
      createMockAudioQueueItem(2, 0, { kind: 'audio', contentTitle: '音声B' })
    ];
    render(
      <MockAudioProviders queue={createMockAudioQueueValue({ queue, currentIndex: 0 })}>
        <VideoQueueListBody />
      </MockAudioProviders>
    );
    expect(screen.getAllByTestId('video-queue-row')).toHaveLength(2);
  });

  // ビューアーの部品は Provider を包まないテストでも描画される
  it('Provider 外では何も出さない（throw もしない）', () => {
    const { container } = render(<VideoQueueListBody />);
    expect(container).toBeEmptyDOMElement();
  });
});
