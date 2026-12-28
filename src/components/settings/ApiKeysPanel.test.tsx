import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiKeysPanel } from './ApiKeysPanel';
import {
  createApiKey,
  getApiKeys,
  revokeApiKey,
  type ApiKeySummary
} from '@/services/api/apiKeysApi';

vi.mock('@/services/api/apiKeysApi');

const makeKey = (over: Partial<ApiKeySummary> = {}): ApiKeySummary => ({
  id: 'k1',
  name: 'リビングのフォトフレーム',
  prefix: 'ta_ab12cd34',
  scopes: ['contents:read', 'files:read'],
  expiresAt: null,
  lastUsedAt: null,
  createdAt: '2026-08-01T00:00:00.000Z',
  ...over
});

const ALL_GRANTABLE = ['contents:read', 'files:read', 'media:read', 'contents:write'];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getApiKeys).mockResolvedValue({ keys: [makeKey()], grantableScopes: ALL_GRANTABLE });
  vi.mocked(revokeApiKey).mockResolvedValue(undefined);
});

describe('ApiKeysPanel', () => {
  it('キー一覧を名前・先頭部分・スコープのラベルで表示する', async () => {
    render(<ApiKeysPanel />);

    expect(await screen.findByText('リビングのフォトフレーム')).toBeInTheDocument();
    // トークン本体は存在しないので prefix で識別する
    expect(screen.getByText('ta_ab12cd34…')).toBeInTheDocument();
    // 生 id ではなく日本語ラベルで見せる
    expect(screen.getByText('作品情報の取得')).toBeInTheDocument();
    expect(screen.getByText('作品リソースの取得')).toBeInTheDocument();
  });

  it('キーが無ければその旨を出す', async () => {
    vi.mocked(getApiKeys).mockResolvedValue({ keys: [], grantableScopes: ALL_GRANTABLE });
    render(<ApiKeysPanel />);
    expect(await screen.findByText('API キーがありません。')).toBeInTheDocument();
  });

  it('期限切れのキーにバッジを出す', async () => {
    vi.mocked(getApiKeys).mockResolvedValue({
      keys: [makeKey({ expiresAt: '2020-01-01T00:00:00.000Z' })],
      grantableScopes: ALL_GRANTABLE
    });
    render(<ApiKeysPanel />);
    expect(await screen.findByText('期限切れ')).toBeInTheDocument();
  });

  it('失効させると一覧を取り直す', async () => {
    const user = userEvent.setup();
    render(<ApiKeysPanel />);

    await user.click(await screen.findByRole('button', { name: '失効させる' }));
    await waitFor(() => expect(revokeApiKey).toHaveBeenCalledWith('k1'));
    expect(getApiKeys).toHaveBeenCalledTimes(2);
  });

  it('取得に失敗したらエラーを出す', async () => {
    vi.mocked(getApiKeys).mockRejectedValue(new Error('取得できませんでした'));
    render(<ApiKeysPanel />);
    expect(await screen.findByText('取得できませんでした')).toBeInTheDocument();
  });

  it('発行すると生トークンを一度だけ見せ、閉じると消える', async () => {
    const user = userEvent.setup();
    vi.mocked(createApiKey).mockResolvedValue({
      key: makeKey({ id: 'k2' }),
      token: 'ta_SECRETTOKEN'
    });
    render(<ApiKeysPanel />);

    await user.click(await screen.findByRole('button', { name: '発行' }));
    await user.type(screen.getByLabelText('名前'), 'テスト');
    await user.click(screen.getByRole('checkbox', { name: '作品情報の取得' }));
    await user.click(screen.getByRole('button', { name: '発行する' }));

    // サーバーはハッシュしか持たないので、ここを逃すと二度と表示できない
    expect(await screen.findByText('ta_SECRETTOKEN')).toBeInTheDocument();
    expect(screen.getByText(/二度と表示できません/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(screen.queryByText('ta_SECRETTOKEN')).not.toBeInTheDocument());
  });
});
