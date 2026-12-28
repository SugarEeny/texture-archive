// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { PersistentVideoProvider } from '../../contexts/PersistentVideoProvider';
import { PersistentAudioProvider } from '../../contexts/PersistentAudioProvider';
import { AudioSettingsPanel } from './AudioSettingsPanel';
import { api } from '../../services/api';
import { resetOverlayPauseLinkForTest } from '../../contexts/overlayPauseLinkStore';

vi.mock('../../services/api', () => ({
  api: {
    getVideoPlayback: vi.fn(),
    getVideoProgress: vi.fn(),
    putVideoProgress: vi.fn()
  }
}));
vi.mock('../../hooks/useContentsCache', () => ({ invalidateCache: vi.fn() }));

function renderPanel() {
  return render(
    <MemoryRouter>
      <PersistentVideoProvider>
        <PersistentAudioProvider>
          <AudioSettingsPanel />
        </PersistentAudioProvider>
      </PersistentVideoProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  resetOverlayPauseLinkForTest();
  vi.mocked(api.getVideoProgress).mockResolvedValue({ position: 0, isFinished: false });
  vi.mocked(api.putVideoProgress).mockResolvedValue({ position: 0, isFinished: true });
});

describe('AudioSettingsPanel', () => {
  it('既定リピートモードのセクションが表示される', () => {
    renderPanel();
    expect(screen.getByText('既定のリピートモード')).toBeInTheDocument();
    expect(screen.getByText('リピートしない')).toBeInTheDocument();
    expect(screen.getByText('1曲リピート')).toBeInTheDocument();
    expect(screen.getByText('キュー全体リピート')).toBeInTheDocument();
  });

  it('リピートモードを選ぶと即座に反映され localStorage に保存される', async () => {
    renderPanel();
    await userEvent.click(screen.getByText('1曲リピート'));
    await waitFor(() => expect(localStorage.getItem('ta:audio:repeatMode')).toBe('one'));
  });

  it('自動再開スイッチが表示され、既定は ON', () => {
    renderPanel();
    const toggle = screen.getByRole('switch', { name: '再生位置の自動再開' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('自動再開スイッチを OFF にすると localStorage に保存される', async () => {
    renderPanel();
    const toggle = screen.getByRole('switch', { name: '再生位置の自動再開' });
    await userEvent.click(toggle);
    await waitFor(() => expect(localStorage.getItem('ta:audio:resumeEnabled')).toBe('false'));
  });

  it('音量の維持範囲セクションが表示される', () => {
    renderPanel();
    expect(screen.getByText('音量の維持範囲')).toBeInTheDocument();
    expect(screen.getByText('常に保存')).toBeInTheDocument();
  });

  it('音量の維持範囲を選ぶと localStorage に保存される', async () => {
    renderPanel();
    await userEvent.click(screen.getByText('タブを閉じるまで'));
    await waitFor(() => expect(localStorage.getItem('ta:audio:volumeScope')).toBe('session'));
  });

  it('重ねた再生の連動スイッチが出て、既定 ON・切り替えで保存される', async () => {
    renderPanel();
    const toggle = screen.getByRole('switch', {
      name: 'メインの一時停止に合わせて重ねた再生も止める'
    });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(toggle);
    await waitFor(() => expect(localStorage.getItem('ta:overlay:pauseLink')).toBe('false'));
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });
});
