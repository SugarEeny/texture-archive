import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DisplaySettingsPanel } from './DisplaySettingsPanel';
import { resetDashboardsStoreForTest } from '../../utils/dashboardsStore';
import { resetHomeSettingForTest } from '../../utils/homeSettingStore';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { resetTagOrderSettingForTest } from '../../utils/tagOrderSettingStore';
import { createMockDashboardSummary } from '../../test-utils/mockDashboard';
import { api } from '../../services/api';

// next-themes は localStorage / DOM class を触る外部依存なのでモックする
const mocks = vi.hoisted(() => ({
  setTheme: vi.fn(),
  theme: { value: 'system' as string }
}));

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: mocks.theme.value, setTheme: mocks.setTheme })
}));

// ホームの表示先はサーバーから取る（HomeTargetField 経由）。外部依存の API だけモックする
vi.mock('../../services/api', () => ({
  api: {
    getDashboards: vi.fn(),
    getHomeSetting: vi.fn(),
    putHomeSetting: vi.fn(),
    getNewBadgeSetting: vi.fn(),
    putNewBadgeSetting: vi.fn(),
    getTagOrderSetting: vi.fn()
  }
}));

const mockApi = vi.mocked(api);

describe('DisplaySettingsPanel', () => {
  beforeEach(() => {
    mocks.setTheme.mockClear();
    mocks.theme.value = 'system';
    localStorage.clear();
    document.documentElement.classList.remove('mono', 'no-marquee');
    resetDashboardsStoreForTest();
    resetHomeSettingForTest();
    resetNewBadgeSettingForTest();
    resetTagOrderSettingForTest();
    mockApi.getTagOrderSetting.mockResolvedValue({ order: 'usage' });
    mockApi.getNewBadgeSetting.mockResolvedValue({
      enabled: true,
      days: 7,
      basis: 'created',
      hideOpened: true
    });
    mockApi.getDashboards.mockResolvedValue([createMockDashboardSummary({ id: 'd1' })]);
    mockApi.getHomeSetting.mockResolvedValue({ kind: 'first-dashboard' });
    mockApi.putHomeSetting.mockImplementation(async (s) => s);
  });

  it('新着バッジの節を含む', async () => {
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    expect(screen.getByRole('heading', { name: '新着バッジ' })).toBeInTheDocument();
  });

  it('タグの並び順の節を含む', async () => {
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    expect(screen.getByText('タグの並び順')).toBeInTheDocument();
  });

  it('明るさの現在値（dark→ダーク選択）と保存先の札を表示する', async () => {
    mocks.theme.value = 'dark';
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    expect(screen.getByText('明るさ')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'ダーク' })).toBeChecked();
    // 保存先は見出しの札で示す（見た目だけが端末保存）
    expect(screen.getAllByText('この端末')).toHaveLength(1);
  });

  it('配色の既定はアクセントで、モノクロを選ぶと <html> に .mono が付き保存される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    expect(screen.getByText('配色')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'アクセント' })).toBeChecked();

    await user.click(screen.getByText('モノクロ'));
    expect(screen.getByRole('radio', { name: 'モノクロ' })).toBeChecked();
    expect(document.documentElement.classList.contains('mono')).toBe(true);
    expect(localStorage.getItem('ta:theme:palette')).toBe('mono');
  });

  it('長い名前を流す設定は既定 ON で、OFF にすると <html> に .no-marquee が付き保存される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    const sw = screen.getByRole('switch', { name: '長い名前を流して表示する' });
    expect(sw).toBeChecked();

    await user.click(sw);
    expect(sw).not.toBeChecked();
    expect(document.documentElement.classList.contains('no-marquee')).toBe(true);
    expect(localStorage.getItem('ta:display:marquee')).toBe('false');
  });

  it('ホームの表示先を含む', async () => {
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    expect(screen.getByText('ホームの表示先')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'すべての作品' })).toBeInTheDocument();
  });

  it('テーマを選ぶと setTheme が呼ばれる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<DisplaySettingsPanel />);
    });
    await user.click(screen.getByText('ダーク'));
    expect(mocks.setTheme).toHaveBeenCalledWith('dark');
  });
});
