import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SessionsPanel } from './SessionsPanel';
import { getSessions, revokeSession, type SessionSummary } from '@/services/auth';

vi.mock('@/services/auth');

const makeSession = (over: Partial<SessionSummary> = {}): SessionSummary => ({
  id: 'abcd1234',
  current: false,
  userAgent: 'Mozilla/5.0 (Macintosh) Chrome/120.0.0.0 Safari/537.36',
  ip: '192.168.1.10',
  createdAt: '2026-08-01T00:00:00.000Z',
  lastAccessedAt: '2026-08-05T10:00:00.000Z',
  expiresAt: '2026-09-01T00:00:00.000Z',
  ...over
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(revokeSession).mockResolvedValue(undefined);
});

describe('SessionsPanel', () => {
  it('セッション一覧を表示する', async () => {
    vi.mocked(getSessions).mockResolvedValue([
      makeSession({ id: 'cur00000', current: true }),
      makeSession({ id: 'old00000', userAgent: 'Mozilla/5.0 (iPhone) Safari/605.1' })
    ]);
    render(<SessionsPanel />);

    expect(await screen.findByText('現在の端末')).toBeInTheDocument();
    expect(screen.getByText(/Chrome（Macintosh）/)).toBeInTheDocument();
    expect(screen.getByText(/Safari（iPhone）/)).toBeInTheDocument();
  });

  // 現在の端末を消すと操作中に突然ログアウトするため、導線を出さない
  it('現在の端末には失効ボタンを出さない', async () => {
    vi.mocked(getSessions).mockResolvedValue([makeSession({ id: 'cur00000', current: true })]);
    render(<SessionsPanel />);

    await screen.findByText('現在の端末');
    expect(screen.queryByRole('button', { name: 'ログアウトさせる' })).not.toBeInTheDocument();
  });

  it('他端末を失効させると再取得する', async () => {
    vi.mocked(getSessions)
      .mockResolvedValueOnce([
        makeSession({ id: 'cur00000', current: true }),
        makeSession({ id: 'old00000' })
      ])
      .mockResolvedValueOnce([makeSession({ id: 'cur00000', current: true })]);
    const user = userEvent.setup();
    render(<SessionsPanel />);

    await user.click(await screen.findByRole('button', { name: 'ログアウトさせる' }));

    await waitFor(() => expect(revokeSession).toHaveBeenCalledWith('old00000'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'ログアウトさせる' })).not.toBeInTheDocument()
    );
  });

  it('取得に失敗したらメッセージを出す', async () => {
    vi.mocked(getSessions).mockRejectedValue(new Error('セッション一覧の取得に失敗しました'));
    render(<SessionsPanel />);

    expect(await screen.findByText('セッション一覧の取得に失敗しました')).toBeInTheDocument();
  });

  it('失効に失敗したらメッセージを出す', async () => {
    vi.mocked(getSessions).mockResolvedValue([makeSession({ id: 'old00000' })]);
    vi.mocked(revokeSession).mockRejectedValue(new Error('セッションの失効に失敗しました'));
    const user = userEvent.setup();
    render(<SessionsPanel />);

    await user.click(await screen.findByRole('button', { name: 'ログアウトさせる' }));
    expect(await screen.findByText('セッションの失効に失敗しました')).toBeInTheDocument();
  });
});
