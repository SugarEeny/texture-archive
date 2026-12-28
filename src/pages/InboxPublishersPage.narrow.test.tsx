import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { createMockPublisherInboxItem as mk } from '../test-utils/mockPublisherInboxItem';

vi.mock('../services/api', () => ({
  api: {
    getInboxPublishers: vi.fn(),
    getPublishers: vi.fn(),
    rememberSitePublisher: vi.fn(),
    createPublisher: vi.fn(),
    deletePublisherProfile: vi.fn(),
    deletePublisherProfiles: vi.fn(),
    getInboxCounts: vi.fn().mockResolvedValue({ metadata: 0, creators: 0, publishers: 1 })
  }
}));

import { api } from '../services/api';
import InboxPublishersPage from './InboxPublishersPage';

beforeEach(() => {
  resetInboxCountsForTest();
  vi.clearAllMocks();
  vi.stubGlobal(
    'matchMedia',
    vi
      .fn()
      .mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  );
  vi.mocked(api.getInboxPublishers).mockResolvedValue({
    items: [mk({ profileId: 1, name: 'アルファ社', candidate: { id: 5, name: 'P5', via: 'name' } })]
  });
  vi.mocked(api.getPublishers).mockResolvedValue([]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function renderPage() {
  render(
    <MemoryRouter initialEntries={['/inbox/publishers']}>
      <InboxPublishersPage />
    </MemoryRouter>
  );
  await act(async () => {});
}

describe('InboxPublishersPage（SP 幅）', () => {
  it('まとめて確定の帯は下端に固定（fixed）で出る', async () => {
    await renderPage();
    const bar = await screen.findByTestId('publisher-confirm-all-bar');
    expect(bar.className).toContain('sticky');
    expect(bar.className).toContain('bottom-0');
  });

  it('検索欄がページ内に出る', async () => {
    await renderPage();
    expect(await screen.findByPlaceholderText('名前で検索')).toBeInTheDocument();
    expect(screen.getByText('アルファ社')).toBeInTheDocument();
  });

  it('「選択」が検索欄の隣に出て、押すと選択バーに替わる', async () => {
    const user = userEvent.setup();
    await renderPage();
    const search = await screen.findByPlaceholderText('名前で検索');
    const entry = screen.getByRole('button', { name: '選択' });
    expect(search.closest('.flex')?.parentElement?.contains(entry)).toBe(true);
    await user.click(entry);
    expect(screen.getByText('0件選択中')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('名前で検索')).toBeNull();
    expect(screen.queryByTestId('publisher-confirm-all-bar')).toBeNull();
  });

  it('カードに削除ボタンが出て、押すと確認ダイアログを開く', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(await screen.findByRole('button', { name: '届いたプロフィールを削除' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });
});
