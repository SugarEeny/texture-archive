// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PersistentVideoProvider } from '../../../contexts/PersistentVideoProvider';
import { PersistentAudioProvider } from '../../../contexts/PersistentAudioProvider';
import { AudioSettingsDialog } from './AudioSettingsDialog';
import { api } from '../../../services/api';

vi.mock('../../../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(),
    getVideoProgress: vi.fn(),
    putVideoProgress: vi.fn()
  }
}));
vi.mock('../../../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));

function renderDialog(open: boolean, onOpenChange = vi.fn()) {
  return render(
    <MemoryRouter>
      <PersistentVideoProvider>
        <PersistentAudioProvider>
          <AudioSettingsDialog open={open} onOpenChange={onOpenChange} />
        </PersistentAudioProvider>
      </PersistentVideoProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(api.getVideoProgress).mockResolvedValue({ position: 0, isFinished: false });
  vi.mocked(api.putVideoProgress).mockResolvedValue({ position: 0, isFinished: true });
});

describe('AudioSettingsDialog', () => {
  it('open=false のとき何も表示しない', () => {
    renderDialog(false);
    expect(screen.queryByText('オーディオ設定')).not.toBeInTheDocument();
  });

  it('open=true のとき「オーディオ設定」タイトルが表示される', async () => {
    renderDialog(true);
    expect(await screen.findByText('オーディオ設定')).toBeInTheDocument();
  });

  it('open=true のとき AudioSettingsPanel の「既定のリピートモード」が表示される', async () => {
    renderDialog(true);
    expect(await screen.findByText('既定のリピートモード')).toBeInTheDocument();
  });

  it('X ボタンをクリックすると onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    renderDialog(true, onOpenChange);
    await screen.findByText('オーディオ設定');
    await userEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
