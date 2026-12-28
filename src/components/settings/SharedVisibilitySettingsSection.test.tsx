import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SharedVisibilitySettingsSection } from './SharedVisibilitySettingsSection';
import {
  DEFAULT_SHARED_VISIBILITY,
  resetSharedVisibilitySettingForTest
} from '../../utils/sharedVisibilitySettingStore';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { getSharedVisibilitySetting: vi.fn(), putSharedVisibilitySetting: vi.fn() }
}));

const mockApi = vi.mocked(api);

async function renderLoaded(bookmarkLists: boolean) {
  mockApi.getSharedVisibilitySetting.mockResolvedValue({
    ...DEFAULT_SHARED_VISIBILITY,
    bookmarkLists
  });
  await act(async () => {
    render(<SharedVisibilitySettingsSection />);
  });
}

beforeEach(() => {
  resetSharedVisibilitySettingForTest();
  vi.clearAllMocks();
  mockApi.putSharedVisibilitySetting.mockImplementation(async (s) => s);
});

describe('SharedVisibilitySettingsSection', () => {
  it('節名・スイッチ・説明を出し、保存値を反映する', async () => {
    await renderLoaded(true);
    expect(screen.getByRole('heading', { name: '他のユーザーの共有' })).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: '他のユーザーが共有したブックマークリストを表示する' })
    ).toBeChecked();
    expect(screen.getAllByText(/リンクからは開けます/).length).toBeGreaterThan(0);
  });

  it('切り替えると保存する', async () => {
    await renderLoaded(true);
    await userEvent.click(
      screen.getByRole('switch', { name: '他のユーザーが共有したブックマークリストを表示する' })
    );
    expect(mockApi.putSharedVisibilitySetting).toHaveBeenCalledWith({
      ...DEFAULT_SHARED_VISIBILITY,
      bookmarkLists: false
    });
  });

  it.each([
    ['他のユーザーが共有したマイリストを表示する', 'contentLists'],
    ['他のユーザーが共有したプレイリストを表示する', 'playlists'],
    ['他のユーザーが公開したダッシュボードを表示する', 'dashboards']
  ])('「%s」を切り替えるとその欄だけ保存する', async (name, key) => {
    await renderLoaded(true);
    const sw = screen.getByRole('switch', { name });
    expect(sw).toBeChecked();
    await userEvent.click(sw);
    expect(mockApi.putSharedVisibilitySetting).toHaveBeenCalledWith({
      ...DEFAULT_SHARED_VISIBILITY,
      [key]: false
    });
  });

  it('保存に失敗したら表示を戻す', async () => {
    mockApi.putSharedVisibilitySetting.mockRejectedValue(new Error('x'));
    await renderLoaded(true);
    const sw = screen.getByRole('switch', {
      name: '他のユーザーが共有したブックマークリストを表示する'
    });
    await userEvent.click(sw);
    await waitFor(() => expect(sw).toBeChecked());
  });

  it('取得に失敗したら既定（表示する）で描く', async () => {
    mockApi.getSharedVisibilitySetting.mockRejectedValue(new Error('x'));
    await act(async () => {
      render(<SharedVisibilitySettingsSection />);
    });
    screen.getAllByRole('switch').forEach((sw) => expect(sw).toBeChecked());
  });
});
