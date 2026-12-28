import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('../../services/api', () => ({
  api: { getPlaylists: vi.fn(), getSharedVisibilitySetting: vi.fn() }
}));

import { api } from '../../services/api';
import {
  DEFAULT_SHARED_VISIBILITY,
  resetSharedVisibilitySettingForTest
} from '../../utils/sharedVisibilitySettingStore';
import { PlaylistsSection } from './PlaylistsSection';
import { resetPlaylistsStoreForTest, seedPlaylistsForTest } from '../../utils/playlistsStore';
import type { PlaylistDto } from '../../types/playlist';

const playlist = (over: Partial<PlaylistDto> & { id: number }): PlaylistDto =>
  ({
    name: `PL${over.id}`,
    icon: 'list-music',
    isShared: false,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    sortOrder: over.id,
    ...over
  }) as PlaylistDto;

function renderSection() {
  render(<PlaylistsSection pathname='/' navigate={vi.fn()} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSharedVisibilitySettingForTest();
  resetPlaylistsStoreForTest();
  vi.mocked(api.getSharedVisibilitySetting).mockResolvedValue(DEFAULT_SHARED_VISIBILITY);
  seedPlaylistsForTest([
    playlist({ id: 1, name: '自分の' }),
    playlist({ id: 2, name: '他人の', isOwner: false, isShared: true, ownerName: 'mika' })
  ]);
});

describe('PlaylistsSection の共有表示設定', () => {
  it('オンなら他人の共有プレイリストも出す', async () => {
    renderSection();
    expect(await screen.findByText('他人の')).toBeInTheDocument();
    expect(screen.getByText('自分の')).toBeInTheDocument();
  });

  it('他人の行は自分の行の後ろに並び、自分の行だけ sortable', async () => {
    seedPlaylistsForTest([
      playlist({ id: 2, name: '他人の', isOwner: false, isShared: true, ownerName: 'mika' }),
      playlist({ id: 1, name: '自分の' })
    ]);
    renderSection();
    await screen.findByText('他人の');
    const rows = screen.getAllByTestId('playlist-nav-item');
    expect(rows[0].textContent).toContain('自分の');
    expect(rows[1].textContent).toContain('他人の');
    expect(rows[0].parentElement).toHaveAttribute('aria-roledescription', 'sortable');
    expect(rows[1].parentElement).not.toHaveAttribute('aria-roledescription');
  });

  it('オフなら他人の共有プレイリストを出さない（自分の分は出る）', async () => {
    vi.mocked(api.getSharedVisibilitySetting).mockResolvedValue({
      ...DEFAULT_SHARED_VISIBILITY,
      playlists: false
    });
    renderSection();
    await waitFor(() => expect(api.getSharedVisibilitySetting).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('他人の')).not.toBeInTheDocument());
    expect(screen.getByText('自分の')).toBeInTheDocument();
  });

  it('設定が未取得の間は他人の行を出さない', () => {
    vi.mocked(api.getSharedVisibilitySetting).mockReturnValue(new Promise(() => {}));
    renderSection();
    expect(screen.queryByText('他人の')).not.toBeInTheDocument();
    expect(screen.getByText('自分の')).toBeInTheDocument();
  });
});
