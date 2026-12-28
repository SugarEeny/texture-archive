import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoSettingsDialog } from './VideoSettingsDialog';

// VideoSettingsPanel の複雑なフック依存をモック
vi.mock('../../../services/api', () => ({
  api: {
    getServerInfo: vi.fn(),
    getVideoSettings: vi.fn(),
    putVideoSettings: vi.fn()
  }
}));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }));
import { api } from '../../../services/api';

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
  vi.mocked(api.getServerInfo).mockResolvedValue({
    videoCodecs: { h264: true, hevc: false, av1: false },
    hwAccel: []
  });
});

describe('VideoSettingsDialog', () => {
  it('open=false のとき何も表示しない', () => {
    render(<VideoSettingsDialog open={false} onOpenChange={vi.fn()} />);
    expect(screen.queryByText('ビューア設定')).not.toBeInTheDocument();
  });

  it('open=true のとき「ビューア設定」タイトルが表示される', async () => {
    render(<VideoSettingsDialog open={true} onOpenChange={vi.fn()} />);
    expect(await screen.findByText('ビューア設定')).toBeInTheDocument();
  });

  it('open=true のとき VideoSettingsPanel の「既定の画質」が表示される', async () => {
    render(<VideoSettingsDialog open={true} onOpenChange={vi.fn()} />);
    expect(await screen.findByText('既定の画質')).toBeInTheDocument();
  });

  it('open=true のとき VideoSettingsPanel の「音量の維持範囲」が表示される', async () => {
    render(<VideoSettingsDialog open={true} onOpenChange={vi.fn()} />);
    expect(await screen.findByText('音量の維持範囲')).toBeInTheDocument();
  });

  it('open=true のとき VideoSettingsPanel の「デフォルト再生速度」が表示される', async () => {
    render(<VideoSettingsDialog open={true} onOpenChange={vi.fn()} />);
    expect(await screen.findByText('デフォルト再生速度')).toBeInTheDocument();
  });

  it('X ボタンをクリックすると onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    render(<VideoSettingsDialog open={true} onOpenChange={onOpenChange} />);
    await screen.findByText('ビューア設定');
    await userEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
