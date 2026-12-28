import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueuePanel, type QueuePanelProps } from './QueuePanel';
import * as trackLabel from '../../utils/audioTrackLabel';
import { createMockAudioQueueItem } from '../../test-utils/mockAudioQueue';

vi.mock('../../utils/audioTrackLabel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/audioTrackLabel')>();
  return { ...actual, audioTrackTitle: vi.fn(actual.audioTrackTitle) };
});

function renderPanel(over: Partial<QueuePanelProps> = {}) {
  const props: QueuePanelProps = {
    queue: [
      createMockAudioQueueItem(7, 0, { fileName: '01.mp3' }),
      createMockAudioQueueItem(7, 1, { fileName: '02.mp3' }),
      createMockAudioQueueItem(9, 0, { fileName: '03.mp3' })
    ],
    currentIndex: 0,
    isMixed: false,
    onPlayAt: vi.fn(),
    onRemove: vi.fn(),
    onReorder: vi.fn(),
    onClear: vi.fn(),
    ...over
  };
  render(<QueuePanel {...props} />);
  return props;
}

const rows = () => screen.getAllByTestId('queue-row');

describe('QueuePanel 曲ブックマークの印', () => {
  it('props を省略すると印欄が無い', () => {
    renderPanel();
    expect(screen.queryByRole('button', { name: /ブックマーク/ })).not.toBeInTheDocument();
  });

  it('対象作品の行だけに印欄が出て、済みは押下状態・未は未押下', () => {
    renderPanel({
      bookmarkContentId: 7,
      bookmarkedFileIndexes: new Set([1]),
      onToggleBookmark: vi.fn()
    });
    const [r0, r1, r2] = rows();
    expect(within(r0).getByRole('button', { name: 'この曲をブックマーク' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(within(r1).getByRole('button', { name: 'この曲のブックマークを外す' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(within(r2).queryByRole('button', { name: /ブックマーク/ })).not.toBeInTheDocument();
  });

  it('押すと fileIndex でトグルし、行の再生は呼ばれない', () => {
    const props = renderPanel({
      bookmarkContentId: 7,
      bookmarkedFileIndexes: new Set<number>(),
      onToggleBookmark: vi.fn()
    });
    fireEvent.click(within(rows()[1]).getByRole('button', { name: 'この曲をブックマーク' }));
    expect(props.onToggleBookmark).toHaveBeenCalledWith(1);
    expect(props.onPlayAt).not.toHaveBeenCalled();
  });

  it('headerNote を件数の後ろに出す', () => {
    renderPanel({ headerNote: <span> · ブックマーク済み 3</span> });
    expect(screen.getByText(/ブックマーク済み 3/)).toBeInTheDocument();
  });
});

describe('QueuePanel の再描画', () => {
  it('props が同じ再描画（再生位置だけが変わる親の更新）では行を描き直さない', () => {
    const props: QueuePanelProps = {
      queue: [
        createMockAudioQueueItem(7, 0, { fileName: '01.mp3' }),
        createMockAudioQueueItem(7, 1, { fileName: '02.mp3' })
      ],
      currentIndex: 0,
      isMixed: false,
      onPlayAt: vi.fn(),
      onRemove: vi.fn(),
      onReorder: vi.fn()
    };
    function Parent() {
      const [ms, setMs] = useState(0);
      return (
        <>
          <button onClick={() => setMs(ms + 250)}>tick {ms}</button>
          <QueuePanel {...props} />
        </>
      );
    }
    render(<Parent />);
    const spy = vi.mocked(trackLabel.audioTrackTitle);
    const initial = spy.mock.calls.length;
    expect(initial).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: /tick/ }));
    fireEvent.click(screen.getByRole('button', { name: /tick/ }));
    expect(spy.mock.calls.length).toBe(initial);
  });

  it('currentIndex が変わると行は描き直される', () => {
    const queue = [
      createMockAudioQueueItem(7, 0, { fileName: '01.mp3' }),
      createMockAudioQueueItem(7, 1, { fileName: '02.mp3' })
    ];
    const base: QueuePanelProps = {
      queue,
      currentIndex: 0,
      isMixed: false,
      onPlayAt: vi.fn(),
      onRemove: vi.fn(),
      onReorder: vi.fn()
    };
    const { rerender } = render(<QueuePanel {...base} />);
    const spy = vi.mocked(trackLabel.audioTrackTitle);
    const before = spy.mock.calls.length;
    rerender(<QueuePanel {...base} currentIndex={1} />);
    expect(spy.mock.calls.length).toBeGreaterThan(before);
  });
});
