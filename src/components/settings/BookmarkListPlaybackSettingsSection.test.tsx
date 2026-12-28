import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BookmarkListPlaybackSettingsSection } from './BookmarkListPlaybackSettingsSection';
import { resetBookmarkListPlaybackSettingForTest } from '../../utils/bookmarkListPlaybackSettingStore';
import { api } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: { getBookmarkListPlaybackSetting: vi.fn(), putBookmarkListPlaybackSetting: vi.fn() }
}));

const mockApi = vi.mocked(api);
const SETTING = {
  point: 'manual',
  pointSeconds: 10,
  page: 'manual',
  pageSeconds: 10,
  keepPlaying: false,
  keepProgress: true
} as const;

async function renderLoaded(setting: Record<string, unknown> = {}) {
  mockApi.getBookmarkListPlaybackSetting.mockResolvedValue({ ...SETTING, ...setting });
  await act(async () => {
    render(<BookmarkListPlaybackSettingsSection />);
  });
}

beforeEach(() => {
  resetBookmarkListPlaybackSettingForTest();
  vi.clearAllMocks();
  mockApi.putBookmarkListPlaybackSetting.mockImplementation(async (s) => s);
});

describe('BookmarkListPlaybackSettingsSection', () => {
  it('見出し・補足・2 つの選択欄を表示し、既定では秒数欄を出さない', async () => {
    await renderLoaded();
    expect(
      screen.getByRole('heading', { name: 'ブックマークリストの連続再生' })
    ).toBeInTheDocument();
    expect(screen.getByText('アカウント')).toBeInTheDocument();
    expect(screen.getByText(/区間・曲単体/)).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: /次へを待つ/ })).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /ファイルの終わりまで流す/ })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('点を「ファイルの終わりまで流す」へ変えると 全キーを保存する', async () => {
    await renderLoaded();
    await userEvent.click(screen.getByRole('radio', { name: /ファイルの終わりまで流す/ }));
    expect(mockApi.putBookmarkListPlaybackSetting).toHaveBeenCalledWith({
      ...SETTING,
      point: 'file-end'
    });
  });

  it('点を「秒数で次へ」にすると秒数欄が出て、確定で保存する', async () => {
    await renderLoaded({ point: 'seconds' });
    const input = screen.getByRole('textbox', { name: '点のブックマークの秒数' });
    expect(input).toHaveValue('10');
    await userEvent.clear(input);
    await userEvent.type(input, '30');
    await userEvent.tab();
    expect(mockApi.putBookmarkListPlaybackSetting).toHaveBeenCalledWith({
      ...SETTING,
      point: 'seconds',
      pointSeconds: 30
    });
  });

  it('画像のページ・小説も「秒数で次へ」で秒数欄が出て保存できる', async () => {
    await renderLoaded();
    expect(screen.queryByRole('textbox', { name: 'ページの秒数' })).not.toBeInTheDocument();
    const radios = screen.getAllByRole('radio', { name: /秒数で次へ/ });
    await userEvent.click(radios[1]);
    expect(mockApi.putBookmarkListPlaybackSetting).toHaveBeenCalledWith({
      ...SETTING,
      page: 'seconds'
    });
    expect(await screen.findByRole('textbox', { name: 'ページの秒数' })).toHaveValue('10');
  });

  it('範囲外の秒数は保存しない', async () => {
    await renderLoaded({ page: 'seconds' });
    const input = screen.getByRole('textbox', { name: 'ページの秒数' });
    await userEvent.clear(input);
    await userEvent.type(input, '99999');
    await userEvent.tab();
    expect(mockApi.putBookmarkListPlaybackSetting).not.toHaveBeenCalled();
  });

  it('読み込み中は「読み込み中...」を出す', () => {
    mockApi.getBookmarkListPlaybackSetting.mockReturnValue(new Promise(() => {}));
    render(<BookmarkListPlaybackSettingsSection />);
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
  });

  it('取得に失敗したらエラー文を出す', async () => {
    mockApi.getBookmarkListPlaybackSetting.mockRejectedValue(new Error('boom'));
    render(<BookmarkListPlaybackSettingsSection />);
    await waitFor(() =>
      expect(
        screen.getByText('ブックマークリストの連続再生の設定を読み込めませんでした')
      ).toBeInTheDocument()
    );
  });

  it('「別の種類へ移っても動画・音声を止めない」のスイッチで keepPlaying を保存する', async () => {
    await renderLoaded();
    const sw = screen.getByRole('switch', { name: '別の種類へ移っても動画・音声を止めない' });
    expect(sw).not.toBeChecked();
    expect(
      screen.getByText('最後のブックマークの終わりでも止めずに流し続けます')
    ).toBeInTheDocument();
    await userEvent.click(sw);
    expect(mockApi.putBookmarkListPlaybackSetting).toHaveBeenCalledWith({
      ...SETTING,
      keepPlaying: true
    });
  });

  it('「連続再生中は視聴位置を保存しない」は反転表示で、オンにすると keepProgress=false を保存する', async () => {
    await renderLoaded();
    const sw = screen.getByRole('switch', { name: '連続再生中は視聴位置を保存しない' });
    expect(sw).not.toBeChecked();
    expect(screen.getByText('統計の視聴記録は残ります')).toBeInTheDocument();
    await userEvent.click(sw);
    expect(mockApi.putBookmarkListPlaybackSetting).toHaveBeenCalledWith({
      ...SETTING,
      keepProgress: false
    });
  });
});
