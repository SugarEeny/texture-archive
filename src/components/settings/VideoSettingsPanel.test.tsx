import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoSettingsPanel } from './VideoSettingsPanel';

vi.mock('../../services/api', () => ({
  api: {
    getServerInfo: vi.fn(),
    getVideoSettings: vi.fn(),
    putVideoSettings: vi.fn()
  }
}));
vi.mock('../../utils/pip', () => ({
  canUsePiP: vi.fn()
}));

vi.mock('../../contexts/AuthContext');

import { api } from '../../services/api';
import { canUsePiP } from '../../utils/pip';
import { useAuth } from '../../contexts/AuthContext';

const setRole = (role: 'admin' | 'user') => {
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 'u1', username: 'x', role },
    isAdmin: role === 'admin',
    loading: false,
    needsSetup: false,
    login: vi.fn(),
    logout: vi.fn(),
    completeSetup: vi.fn()
  });
};

const DEVICE_LABELS = [
  'モーダルを開いたら一時停止',
  '既定の画質',
  '音量の維持範囲',
  'ファイル一覧のサムネイル位置',
  'デフォルト再生速度',
  'viewer離脱時（PiP未使用時）'
];

const makeLocalStorageMock = () => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    }
  };
};
vi.stubGlobal('localStorage', makeLocalStorageMock());

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getVideoSettings).mockResolvedValue({ preferredCodec: 'h264' });
  vi.mocked(api.putVideoSettings).mockResolvedValue({ preferredCodec: 'h264' });
  vi.mocked(canUsePiP).mockReturnValue(true);
  setRole('admin');
});

describe('VideoSettingsPanel（見える範囲）', () => {
  // 端末に保存する設定なので、権限にもサーバーの応答にも左右されない
  it('一般ユーザーには端末の 6 項目だけを出し、サーバーの設定は取りにいかない', () => {
    setRole('user');
    render(<VideoSettingsPanel />);
    for (const label of DEVICE_LABELS) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText('トランスコード優先コーデック')).not.toBeInTheDocument();
    expect(screen.queryByText('サーバー全体の設定')).not.toBeInTheDocument();
    expect(api.getServerInfo).not.toHaveBeenCalled();
  });

  it('サーバーの情報が取れなくても 6 項目は使え、コーデックの欄だけ失敗を伝える', async () => {
    vi.mocked(api.getServerInfo).mockRejectedValue(new Error('boom'));
    render(<VideoSettingsPanel />);
    for (const label of DEVICE_LABELS) expect(screen.getByText(label)).toBeInTheDocument();
    expect(await screen.findByText('変換の設定を読み込めませんでした')).toBeInTheDocument();
  });
});

describe('VideoSettingsPanel', () => {
  it('サーバ未対応コーデックは選択肢に出さない（h264 のみ対応）', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    expect(await screen.findByText('H.264')).toBeInTheDocument();
    expect(screen.queryByText('HEVC')).toBeNull();
    expect(screen.queryByText('AV1')).toBeNull();
  });

  it('サーバが HEVC 対応なら選択肢に出す', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: true, av1: false },
      hwAccel: ['videotoolbox']
    });
    render(<VideoSettingsPanel />);
    expect(await screen.findByText('HEVC')).toBeInTheDocument();
  });

  it('既定画質を選ぶと localStorage に保存', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    await userEvent.click(screen.getByText('720p'));
    await waitFor(() => expect(localStorage.getItem('ta:video:quality')).toBe('720p'));
  });

  it('音量の維持範囲セクションが表示される', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    expect(screen.getByText('音量の維持範囲')).toBeInTheDocument();
    expect(screen.getByText('タブを閉じるまで')).toBeInTheDocument();
    expect(screen.getByText('アプリ起動中のみ')).toBeInTheDocument();
    expect(screen.getByText('常に保存')).toBeInTheDocument();
  });

  it('音量の維持範囲を選ぶと localStorage に保存', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    await userEvent.click(screen.getByText('常に保存'));
    await waitFor(() => expect(localStorage.getItem('ta:video:volumeScope')).toBe('local'));
  });

  it('ファイル一覧のサムネイル位置セクションが表示される', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    expect(screen.getByText('ファイル一覧のサムネイル位置')).toBeInTheDocument();
    expect(screen.getByText('先頭')).toBeInTheDocument();
    expect(screen.getByText('3秒')).toBeInTheDocument();
    expect(screen.getByText('10秒')).toBeInTheDocument();
  });

  it('サムネイル位置を選ぶと localStorage に保存', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    await userEvent.click(screen.getByText('5秒'));
    await waitFor(() => expect(localStorage.getItem('ta:video:thumbnailOffset')).toBe('5000'));
  });

  it('PiP対応環境では「viewer離脱時（PiP未使用時）」セクションが表示される', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    expect(screen.getByText('viewer離脱時（PiP未使用時）')).toBeInTheDocument();
    expect(screen.getByText('停止して閉じる')).toBeInTheDocument();
    expect(screen.getByText('自動でPiP')).toBeInTheDocument();
    expect(screen.getByText('音声のみで続ける')).toBeInTheDocument();
  });

  it('PiP非対応環境でも離脱時の挙動は選べ、「自動でPiP」だけ出ない（iPhone のホーム画面アプリ等）', async () => {
    vi.mocked(canUsePiP).mockReturnValue(false);
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    expect(screen.getByText('viewer離脱時（PiP未使用時）')).toBeInTheDocument();
    expect(screen.getByText('停止して閉じる')).toBeInTheDocument();
    expect(screen.getByText('音声のみで続ける')).toBeInTheDocument();
    expect(screen.queryByText('自動でPiP')).toBeNull();
  });

  it('PiP非対応環境で「自動でPiP」が保存済みなら「停止して閉じる」が選ばれて見える（実際も止まる）', async () => {
    vi.mocked(canUsePiP).mockReturnValue(false);
    localStorage.setItem('ta:video:leaveBehavior', 'pip');
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    expect(screen.getByRole('radio', { name: /停止して閉じる/ })).toBeChecked();
  });

  it('離脱時の挙動を「音声のみで続ける」に切り替えると localStorage に保存', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    await userEvent.click(screen.getByText('音声のみで続ける'));
    await waitFor(() => expect(localStorage.getItem('ta:video:leaveBehavior')).toBe('audio'));
  });

  it('離脱時の挙動を「自動でPiP」に切り替えると localStorage に保存', async () => {
    vi.mocked(api.getServerInfo).mockResolvedValue({
      videoCodecs: { h264: true, hevc: false, av1: false },
      hwAccel: []
    });
    render(<VideoSettingsPanel />);
    await screen.findByText('H.264');
    await userEvent.click(screen.getByText('自動でPiP'));
    await waitFor(() => expect(localStorage.getItem('ta:video:leaveBehavior')).toBe('pip'));
  });
});
