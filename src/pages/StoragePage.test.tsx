import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../services/api', () => ({
  api: {
    getStorageOverview: vi.fn(),
    getStorageCleanupTargets: vi.fn(),
    deletePageCache: vi.fn(),
    deleteStagingLeftovers: vi.fn(),
    deleteTranscodeLeftovers: vi.fn()
  }
}));

const mockUseAuth = vi.fn();
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth()
}));

import { api } from '../services/api';
import StoragePage from './StoragePage';

const mockOverview = vi.mocked(api.getStorageOverview);
const mockTargets = vi.mocked(api.getStorageCleanupTargets);

function overviewFixture() {
  return {
    disk: { total: 1000, free: 400, used: 600 },
    data: { total: 300, buckets: [{ id: 'contents', bytes: 300 }] },
    contentTypes: [{ id: 'manga', name: '漫画', bytes: 300, count: 1 }],
    contents: {
      items: [
        {
          id: 1,
          title: '作品A',
          label: null,
          contentTypeId: 'manga',
          bytes: 300,
          ownBytes: 300,
          variants: [],
          isVariant: false
        }
      ],
      restCount: 0,
      restBytes: 0
    },
    trash: { bytes: 0, count: 0 },
    orphans: { items: [], bytes: 0, truncated: false },
    scannedAt: '2026-08-14T00:00:00Z',
    durationMs: 5
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <StoragePage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  mockOverview.mockReset().mockResolvedValue(overviewFixture());
  mockTargets.mockReset().mockResolvedValue({
    staging: { items: [], activeCount: 0 },
    transcode: { items: [] },
    pageCache: { bytes: 40 },
    inboxThumbnails: { count: 0, bytes: 0 },
    inboxProfileImages: { count: 0, bytes: 0 },
    inboxFiles: { count: 0, bytes: 0 }
  });
  mockUseAuth.mockReturnValue({ isAdmin: true });
});

describe('StoragePage', () => {
  it('主要なセクションを表示する', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByText('ディスク')).toBeInTheDocument());
    expect(screen.getByText('用途別')).toBeInTheDocument();
    expect(screen.getByText('種類別')).toBeInTheDocument();
    expect(screen.getByText('作品別')).toBeInTheDocument();
    expect(screen.getByText('作品A')).toBeInTheDocument();
  });

  it('admin には削除セクションを出す', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByText('不要データの削除')).toBeInTheDocument());
  });

  it('一般ユーザーには削除セクションを出さず、候補の取得もしない', async () => {
    mockUseAuth.mockReturnValue({ isAdmin: false });

    renderPage();

    await waitFor(() => expect(screen.getByText('ディスク')).toBeInTheDocument());
    expect(screen.queryByText('不要データの削除')).not.toBeInTheDocument();
    // 削除候補の走査はサーバー側で DB とディスクを読むため、非 admin では呼ばない
    expect(mockTargets).not.toHaveBeenCalled();
  });

  it('取得に失敗したらエラーと再試行を出す', async () => {
    mockOverview.mockRejectedValue(new Error('取得できません'));

    renderPage();

    await waitFor(() => expect(screen.getByText(/取得できません/)).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '再試行' })).toBeInTheDocument();
  });
});
