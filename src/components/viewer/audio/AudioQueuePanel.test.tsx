import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AudioQueuePanel } from './AudioQueuePanel';
import { createMockAudioQueueItem } from '../../../test-utils/mockAudioQueue';

function renderPanel(over: Partial<Parameters<typeof AudioQueuePanel>[0]> = {}) {
  const props = {
    queue: [
      createMockAudioQueueItem(7, 0, { fileName: '01.mp3' }),
      createMockAudioQueueItem(7, 1, { fileName: '02.mp3' })
    ],
    currentIndex: 0,
    isMixed: false,
    onPlayAt: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
    onClear: vi.fn(),
    ...over
  };
  render(<AudioQueuePanel {...props} />);
  return props;
}

describe('AudioQueuePanel', () => {
  it('キューの全トラックを行として表示する', () => {
    renderPanel();
    expect(screen.getAllByTestId('audio-queue-row')).toHaveLength(2);
    // メタデータが無いので拡張子を除いたファイル名へフォールバックする
    expect(screen.getByText('01')).toBeInTheDocument();
    expect(screen.getByText('02')).toBeInTheDocument();
  });

  it('アーティストが割れているキューでは各行にアーティストを出す', () => {
    renderPanel({
      queue: [
        createMockAudioQueueItem(7, 0, { trackTitle: 'A', trackArtist: '佐藤ひとし' }),
        createMockAudioQueueItem(7, 1, { trackTitle: 'B', trackArtist: '鈴木みなと' })
      ]
    });
    expect(screen.getByText('佐藤ひとし')).toBeInTheDocument();
    expect(screen.getByText('鈴木みなと')).toBeInTheDocument();
  });

  it('全曲同じアーティストなら行にアーティストを出さない', () => {
    renderPanel({
      queue: [
        createMockAudioQueueItem(7, 0, { trackTitle: 'A', trackArtist: '佐藤ひとし' }),
        createMockAudioQueueItem(7, 1, { trackTitle: 'B', trackArtist: '佐藤ひとし' })
      ]
    });
    expect(screen.queryByText('佐藤ひとし')).not.toBeInTheDocument();
  });

  it('行クリックが onPlayAt に伝播する', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByText('02'));
    expect(props.onPlayAt).toHaveBeenCalledWith(1);
  });

  it('空キューではプレースホルダを表示する', () => {
    renderPanel({ queue: [], currentIndex: -1 });
    expect(screen.getByText('キューは空です')).toBeInTheDocument();
  });

  it('ヘッダーにトラック数と「キューをクリア」ボタンを表示し、押下で onClear が呼ばれる', () => {
    const props = renderPanel();
    expect(screen.getByText('2 トラック')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'キューをクリア' }));
    expect(props.onClear).toHaveBeenCalled();
  });

  it('空キューではクリアボタンを表示しない', () => {
    renderPanel({ queue: [], currentIndex: -1 });
    expect(screen.queryByRole('button', { name: 'キューをクリア' })).toBeNull();
  });

  it('混在キューではドラッグハンドルが各行に付く', () => {
    renderPanel({
      queue: [createMockAudioQueueItem(7, 0), createMockAudioQueueItem(8, 0)],
      isMixed: true
    });
    expect(screen.getAllByLabelText('並べ替え')).toHaveLength(2);
  });
});
