import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../services/api', () => ({ api: { getPlayQueueByIds: vi.fn() } }));
vi.mock('../../contexts/ContentSelectionContext', () => ({
  useContentSelectionCtx: vi.fn()
}));

import { api } from '../../services/api';
import { useContentSelectionCtx } from '../../contexts/ContentSelectionContext';
import { SelectionQueueButton } from './SelectionQueueButton';
import { MockAudioProviders, createMockAudioQueueValue } from '../../test-utils/mockAudioQueue';

const mocked = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const mockedCtx = vi.mocked(useContentSelectionCtx);

const track = (contentId: number, fileIndex = 0) => ({
  contentId,
  fileIndex,
  fileName: `${fileIndex}.mp3`,
  kind: 'audio' as const,
  durationMs: 1000,
  contentTitle: `作品${contentId}`,
  thumbnailUrl: null,
  version: 'v1',
  trackTitle: null,
  trackArtist: null,
  albumName: null
});

function setSelection(ids: string[]) {
  mockedCtx.mockReturnValue({
    selectedIds: new Set(ids)
  } as unknown as ReturnType<typeof useContentSelectionCtx>);
}

function renderButton(enqueueContent = vi.fn(), withProvider = true) {
  const ui = <SelectionQueueButton />;
  const result = withProvider
    ? render(
        <MockAudioProviders queue={createMockAudioQueueValue({ enqueueContent })}>
          {ui}
        </MockAudioProviders>
      )
    : render(ui);
  return { ...result, enqueueContent };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.getPlayQueueByIds.mockResolvedValue({ tracks: [], truncated: false, limit: 500 });
  setSelection(['5', '2', '8']);
});

describe('SelectionQueueButton', () => {
  it('Provider 外では出さない（throw もしない）', () => {
    renderButton(vi.fn(), false);
    expect(screen.queryByLabelText('キューに追加')).toBeNull();
  });

  // 選んだ順のまま渡す（並べ替えない）。Set の挿入順 = 選んだ順
  it('選んだ順の id で API を呼ぶ', async () => {
    mocked.getPlayQueueByIds.mockResolvedValue({
      tracks: [track(5), track(2)],
      truncated: false,
      limit: 500
    });
    renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() => expect(mocked.getPlayQueueByIds).toHaveBeenCalledTimes(1));
    expect(mocked.getPlayQueueByIds.mock.calls[0][0]).toEqual([5, 2, 8]);
  });

  it('組んだキューで enqueue が呼ばれ play（キューの置き換え）は呼ばれない', async () => {
    mocked.getPlayQueueByIds.mockResolvedValue({
      tracks: [track(5), track(2)],
      truncated: false,
      limit: 500
    });
    const { enqueueContent } = renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() => expect(enqueueContent).toHaveBeenCalledTimes(1));
    expect(enqueueContent.mock.calls[0][0]).toHaveLength(2);
    await waitFor(() =>
      expect(screen.getByTestId('selection-queue-notice')).toHaveTextContent('キューに追加しました')
    );
  });

  it('上限で打ち切られたら注意を出す', async () => {
    mocked.getPlayQueueByIds.mockResolvedValue({
      tracks: [track(5)],
      truncated: true,
      limit: 500
    });
    renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() =>
      expect(screen.getByTestId('selection-queue-notice')).toHaveTextContent('上限の 500 トラック')
    );
  });

  it('展開が空なら理由を出す', async () => {
    const { enqueueContent } = renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() =>
      expect(screen.getByTestId('selection-queue-notice')).toHaveTextContent('ありませんでした')
    );
    expect(enqueueContent).not.toHaveBeenCalled();
  });

  it('取得に失敗したら理由を出す', async () => {
    mocked.getPlayQueueByIds.mockRejectedValue(new Error('boom'));
    renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() =>
      expect(screen.getByTestId('selection-queue-notice')).toHaveTextContent(
        'キューに追加できませんでした'
      )
    );
  });

  it('選択が変わると notice が消える', async () => {
    const { rerender } = renderButton();
    await userEvent.click(screen.getByLabelText('キューに追加'));
    await waitFor(() =>
      expect(screen.getByTestId('selection-queue-notice')).toHaveTextContent('ありませんでした')
    );

    setSelection(['9']);
    rerender(
      <MockAudioProviders queue={createMockAudioQueueValue({ enqueueContent: vi.fn() })}>
        <SelectionQueueButton />
      </MockAudioProviders>
    );
    expect(screen.queryByTestId('selection-queue-notice')).toBeNull();
  });
});
