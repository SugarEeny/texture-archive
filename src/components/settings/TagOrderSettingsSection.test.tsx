import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagOrderSettingsSection } from './TagOrderSettingsSection';
import { resetTagOrderSettingForTest } from '../../utils/tagOrderSettingStore';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { getTagOrderSetting: vi.fn(), putTagOrderSetting: vi.fn() }
}));

const mockApi = vi.mocked(api);

async function renderSection() {
  await act(async () => {
    render(<TagOrderSettingsSection />);
  });
}

beforeEach(() => {
  resetTagOrderSettingForTest();
  vi.clearAllMocks();
  mockApi.getTagOrderSetting.mockResolvedValue({ order: 'usage' });
  mockApi.putTagOrderSetting.mockImplementation(async (s) => s);
});

describe('TagOrderSettingsSection', () => {
  it('今の並び順を選択中で示す', async () => {
    mockApi.getTagOrderSetting.mockResolvedValue({ order: 'name' });
    await renderSection();
    expect(screen.getByRole('heading', { name: 'タグ' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '名前順' })).toBeChecked();
  });

  it('選ぶと保存して切り替わる', async () => {
    await renderSection();
    await userEvent.click(screen.getByRole('radio', { name: '新しく登録した順' }));
    expect(mockApi.putTagOrderSetting).toHaveBeenCalledWith({ order: 'newest' });
    expect(screen.getByRole('radio', { name: '新しく登録した順' })).toBeChecked();
  });

  it('保存に失敗したら元の選択へ戻す', async () => {
    mockApi.putTagOrderSetting.mockRejectedValue(new Error('boom'));
    await renderSection();
    await userEvent.click(screen.getByRole('radio', { name: '名前順' }));
    expect(screen.getByRole('radio', { name: '使用件数の多い順' })).toBeChecked();
  });

  it('取得に失敗しても節は残し、読み込めなかったことを伝える', async () => {
    mockApi.getTagOrderSetting.mockRejectedValue(new Error('boom'));
    await renderSection();
    expect(screen.getByRole('heading', { name: 'タグ' })).toBeInTheDocument();
    expect(screen.getByText('タグの並び順の設定を読み込めませんでした')).toBeInTheDocument();
  });
});
