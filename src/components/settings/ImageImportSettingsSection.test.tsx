import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ImageImportSettingsSection } from './ImageImportSettingsSection';

vi.mock('../../services/imageImportSettingsApi', () => ({
  getImageImportSettings: vi.fn(),
  putImageImportSettings: vi.fn()
}));

import {
  getImageImportSettings,
  putImageImportSettings,
  type ImageImportSettings
} from '../../services/imageImportSettingsApi';

const defaults: ImageImportSettings = {
  icon: { resize: { enabled: false, maxSize: 512 }, webp: { enabled: false, quality: 80 } },
  banner: { resize: { enabled: false, maxSize: 1600 }, webp: { enabled: false, quality: 80 } }
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getImageImportSettings).mockResolvedValue(structuredClone(defaults));
  vi.mocked(putImageImportSettings).mockImplementation(async (s) => structuredClone(s));
});

async function renderGroup(name: 'アイコン' | 'バナー') {
  render(<ImageImportSettingsSection />);
  return within(await screen.findByRole('region', { name }));
}

describe('ImageImportSettingsSection', () => {
  it('既定では数値の行が出ない', async () => {
    const icon = await renderGroup('アイコン');
    expect(icon.getByRole('switch', { name: '縮小する' })).not.toBeChecked();
    expect(icon.getByRole('switch', { name: 'WebP に変換する' })).not.toBeChecked();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('縮小スイッチ ON で上限の行が出て、enabled が PUT に載る', async () => {
    const icon = await renderGroup('アイコン');
    await userEvent.click(icon.getByRole('switch', { name: '縮小する' }));
    expect(await icon.findByRole('textbox', { name: '長辺の上限' })).toHaveValue('512');
    await waitFor(() =>
      expect(putImageImportSettings).toHaveBeenCalledWith({
        ...defaults,
        icon: { ...defaults.icon, resize: { enabled: true, maxSize: 512 } }
      })
    );
  });

  it('WebP スイッチ ON で品質の行が出る（バナー側だけが変わる）', async () => {
    const banner = await renderGroup('バナー');
    await userEvent.click(banner.getByRole('switch', { name: 'WebP に変換する' }));
    expect(await banner.findByRole('textbox', { name: '品質' })).toHaveValue('80');
    await waitFor(() =>
      expect(putImageImportSettings).toHaveBeenCalledWith({
        ...defaults,
        banner: { ...defaults.banner, webp: { enabled: true, quality: 80 } }
      })
    );
  });

  it('上限を変えると PUT に載る', async () => {
    vi.mocked(getImageImportSettings).mockResolvedValue({
      ...defaults,
      icon: { ...defaults.icon, resize: { enabled: true, maxSize: 512 } }
    });
    const icon = await renderGroup('アイコン');
    const input = await icon.findByRole('textbox', { name: '長辺の上限' });
    await userEvent.clear(input);
    await userEvent.type(input, '256');
    await userEvent.tab();
    await waitFor(() =>
      expect(putImageImportSettings).toHaveBeenCalledWith({
        ...defaults,
        icon: { ...defaults.icon, resize: { enabled: true, maxSize: 256 } }
      })
    );
  });

  it('読み込み失敗で文言を出す', async () => {
    vi.mocked(getImageImportSettings).mockRejectedValue(new Error('x'));
    render(<ImageImportSettingsSection />);
    expect(
      await screen.findByText('取り込む画像の設定の読み込みに失敗しました')
    ).toBeInTheDocument();
  });
});
