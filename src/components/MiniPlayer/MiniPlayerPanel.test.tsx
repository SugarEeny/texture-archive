import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MiniPlayerPanel, type MiniPlayerTab } from './MiniPlayerPanel';
import {
  MockAudioProviders,
  createMockAudioQueueValue,
  createMockAudioQueueItem
} from '../../test-utils/mockAudioQueue';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue
} from '../../test-utils/mockOverlayPlayback';

function renderPanel(opts: { queueLen: number; layerLen: number; tab?: MiniPlayerTab }) {
  const onTabChange = vi.fn();
  const queue = createMockAudioQueueValue({
    queue: Array.from({ length: opts.queueLen }, (_, i) => createMockAudioQueueItem(7, i)),
    currentIndex: opts.queueLen > 0 ? 0 : -1
  });
  const layers = Array.from({ length: opts.layerLen }, (_, i) =>
    createMockOverlayLayer({ id: `a:${i}:0`, contentId: i })
  );
  render(
    <OverlayPlaybackMockProvider value={createMockOverlayPlaybackValue({ layers })}>
      <MockAudioProviders queue={queue}>
        <MiniPlayerPanel
          variant='header'
          tab={opts.tab ?? 'queue'}
          onTabChange={onTabChange}
          mode='audio'
          onOpenViewer={vi.fn()}
        />
      </MockAudioProviders>
    </OverlayPlaybackMockProvider>
  );
  return { onTabChange, queue };
}

describe('MiniPlayerPanel', () => {
  it('キュータブでは一覧、重ねタブでは重ねの一覧を出す', () => {
    renderPanel({ queueLen: 2, layerLen: 1, tab: 'queue' });
    expect(screen.getByTestId('mini-queue-list')).toBeInTheDocument();
    expect(screen.queryByTestId('overlay-layer-row')).toBeNull();
  });

  it('tab=overlay なら重ねの行が出てキューは出ない', () => {
    renderPanel({ queueLen: 2, layerLen: 1, tab: 'overlay' });
    expect(screen.getByTestId('overlay-layer-row')).toBeInTheDocument();
    expect(screen.queryByTestId('mini-queue-list')).toBeNull();
  });

  it('タブの件数と選択状態', () => {
    renderPanel({ queueLen: 8, layerLen: 3, tab: 'overlay' });
    expect(screen.getByRole('tab', { name: /^キュー\s*8$/ })).toHaveAttribute(
      'aria-selected',
      'false'
    );
    expect(screen.getByRole('tab', { name: /^重ねている再生\s*3$/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('タブを押すと onTabChange', async () => {
    const { onTabChange } = renderPanel({ queueLen: 2, layerLen: 1, tab: 'queue' });
    await userEvent.click(screen.getByRole('tab', { name: /重ねている再生/ }));
    expect(onTabChange).toHaveBeenCalledWith('overlay');
  });

  it('キューが空なら重ねタブだけ（tab=queue でも重ねを出す）', () => {
    renderPanel({ queueLen: 0, layerLen: 1, tab: 'queue' });
    expect(screen.queryByRole('tab', { name: /^キュー/ })).toBeNull();
    expect(screen.getByTestId('overlay-layer-row')).toBeInTheDocument();
  });

  it('キューの行の × はキューの removeAt へつなぐ', () => {
    const { queue } = renderPanel({ queueLen: 2, layerLen: 0, tab: 'queue' });
    fireEvent.click(screen.getAllByRole('button', { name: 'キューから削除' })[1]);
    expect(queue.removeAt).toHaveBeenCalledWith(1);
  });
});
