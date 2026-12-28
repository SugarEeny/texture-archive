import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NewBadgeSettingsSection } from './NewBadgeSettingsSection';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { getNewBadgeSetting: vi.fn(), putNewBadgeSetting: vi.fn() }
}));

const mockApi = vi.mocked(api);
const SETTING = { enabled: true, days: 7, basis: 'created', hideOpened: true } as const;

async function renderLoaded(setting: Record<string, unknown> = SETTING) {
  mockApi.getNewBadgeSetting.mockResolvedValue({ ...SETTING, ...setting });
  await act(async () => {
    render(<NewBadgeSettingsSection />);
  });
}

beforeEach(() => {
  resetNewBadgeSettingForTest();
  vi.clearAllMocks();
  mockApi.putNewBadgeSetting.mockImplementation(async (s) => s);
});

describe('NewBadgeSettingsSection', () => {
  it('見出しと現在値（スイッチ・期間・基準日）を表示する', async () => {
    await renderLoaded({ days: 14, basis: 'release', hideOpened: false });
    expect(screen.getByRole('heading', { name: '新着バッジ' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '新着バッジを表示' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: '新着とみなす期間' })).toHaveValue('14');
    expect(screen.getByRole('radio', { name: /発売日/ })).toBeChecked();
    expect(
      screen.getByRole('switch', { name: 'ビューアーで一度開いたら非表示' })
    ).not.toBeChecked();
  });

  it('表示スイッチの変更は 4 キー全部を保存する', async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole('switch', { name: '新着バッジを表示' }));
    expect(mockApi.putNewBadgeSetting).toHaveBeenCalledWith({
      enabled: false,
      days: 7,
      basis: 'created',
      hideOpened: true
    });
  });

  it('期間を確定すると保存する', async () => {
    await renderLoaded();
    const input = screen.getByRole('textbox', { name: '新着とみなす期間' });
    await userEvent.clear(input);
    await userEvent.type(input, '30');
    await userEvent.tab();
    expect(mockApi.putNewBadgeSetting).toHaveBeenCalledWith({ ...SETTING, days: 30 });
  });

  it('基準日を発売日に切り替えて保存する', async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole('radio', { name: /発売日/ }));
    expect(mockApi.putNewBadgeSetting).toHaveBeenCalledWith({ ...SETTING, basis: 'release' });
  });

  it('「一度開いたら非表示」を切り替えて保存する', async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole('switch', { name: 'ビューアーで一度開いたら非表示' }));
    expect(mockApi.putNewBadgeSetting).toHaveBeenCalledWith({ ...SETTING, hideOpened: false });
  });

  it('表示 OFF のとき残りの 3 欄が無効になる', async () => {
    await renderLoaded({ enabled: false });
    expect(screen.getByRole('textbox', { name: '新着とみなす期間' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /登録日/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /発売日/ })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'ビューアーで一度開いたら非表示' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: '新着バッジを表示' })).toBeEnabled();
  });

  it('読み込み中は「読み込み中...」を出す', () => {
    mockApi.getNewBadgeSetting.mockReturnValue(new Promise(() => {}));
    render(<NewBadgeSettingsSection />);
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
  });

  it('取得に失敗したらエラー文を出す', async () => {
    mockApi.getNewBadgeSetting.mockRejectedValue(new Error('boom'));
    render(<NewBadgeSettingsSection />);
    await waitFor(() =>
      expect(screen.getByText('新着バッジの設定を読み込めませんでした')).toBeInTheDocument()
    );
  });
});
