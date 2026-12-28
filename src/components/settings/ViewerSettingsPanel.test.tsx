import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerSettingsPanel } from './ViewerSettingsPanel';
import { resetViewerSettingsCacheForTest } from '../../utils/viewerSettingsCache';
import { resetPsdAlwaysShowForTest } from '../../hooks/viewer/usePsdAlwaysShow';
import type { ViewerSettings } from '../../types/viewer';
import { DEFAULT_DOCUMENT_VIEWER_SETTINGS } from '../../utils/document/viewerSettings';

const mockSettings: ViewerSettings = {
  manga: {
    pc: { direction: 'rtl', layout: 'spread', imageGap: 0, pageMode: 'paged' },
    sp: { direction: 'rtl', layout: 'single', imageGap: 0, pageMode: 'paged' }
  },
  cg: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 4, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 4, pageMode: 'paged' }
  },
  image: {
    pc: { direction: 'ltr', layout: 'single', imageGap: 8, pageMode: 'paged' },
    sp: { direction: 'ltr', layout: 'single', imageGap: 8, pageMode: 'paged' }
  },
  text: {
    pc: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS },
    sp: { ...DEFAULT_DOCUMENT_VIEWER_SETTINGS }
  },
  imageCommon: { interpolation: 'auto', interpolationRules: [], fitUpscale: false }
};

vi.mock('../../services/api', () => ({
  api: {
    getViewerSettings: vi.fn(),
    putViewerSettings: vi.fn()
  }
}));

import { api } from '../../services/api';

// jsdom の localStorage はメソッドが不完全なため注入する（画質モード・連動フラグが利用）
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

describe('ViewerSettingsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewerSettingsCacheForTest();
    resetPsdAlwaysShowForTest();
    localStorage.clear();
    vi.mocked(api.getViewerSettings).mockResolvedValue(mockSettings);
    vi.mocked(api.putViewerSettings).mockImplementation(async (s) => s);
  });

  it('読み込み後に PC/スマホ切替タブとマンガタブ・画質ラジオを表示する', async () => {
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    expect(screen.getByRole('tab', { name: 'PC' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'スマホ（SP）' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'マンガ' })).toBeInTheDocument();
    expect(screen.getByText('画質')).toBeInTheDocument();
    expect(screen.getByText('ビューア共通')).toBeInTheDocument();
  });

  it('デフォルトは PC タブ: マンガの PC 設定（左方向 右綴じ / 見開き）が表示される', async () => {
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    // PC manga は spread (見開き) なので見開きが選択されている
    expect(screen.getByRole('radio', { name: /^見開き/ })).toBeChecked();
  });

  it('スマホ（SP）タブに切り替えると manga.sp 設定（単ページ）が表示される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('tab', { name: 'スマホ（SP）' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: /^単ページ/ })).toBeChecked());
  });

  it('CGタブに切り替えると CG の向き（右方向（左綴じ））が選択状態になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('tab', { name: 'CG' }));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^右方向（左綴じ）/ })).toBeChecked()
    );
  });

  it('PC タブで設定変更すると manga.pc のみ更新され manga.sp は保持される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    // 単ページに変更
    await user.click(screen.getByRole('radio', { name: /^単ページ/ }));
    const arg = vi.mocked(api.putViewerSettings).mock.calls.at(-1)?.[0];
    expect(arg?.manga.pc.layout).toBe('single');
    expect(arg?.manga.sp.layout).toBe('single'); // SP は変わらない
  });

  it('「全タイプで同じ余白を使う」をONにすると選択中 surface の全タイプ同一 gap で保存される', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('checkbox', { name: '全タイプで同じ余白を使う' }));
    const arg = vi.mocked(api.putViewerSettings).mock.calls.at(-1)?.[0];
    // PC surface の全タイプが manga.pc.imageGap (0) で揃えられる
    expect(arg?.manga.pc.imageGap).toBe(0);
    expect(arg?.cg.pc.imageGap).toBe(0);
    expect(arg?.image.pc.imageGap).toBe(0);
    // SP surface は変わらない
    expect(arg?.cg.sp.imageGap).toBe(4);
    expect(arg?.image.sp.imageGap).toBe(8);
  });

  it('拡大時の補間セクションを表示する', async () => {
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    expect(screen.getByText('拡大時の補間')).toBeInTheDocument();
    expect(screen.getByText('タグごとの自動適用（上から優先）')).toBeInTheDocument();
  });

  it('全体表示の引き伸ばしトグルを表示する', async () => {
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    expect(screen.getByRole('switch', { name: '全体表示で引き伸ばす' })).not.toBeChecked();
  });

  it('引き伸ばしを有効にすると imageCommon だけ差し替えた全体 PUT になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('switch', { name: '全体表示で引き伸ばす' }));
    const arg = vi.mocked(api.putViewerSettings).mock.calls.at(-1)?.[0];
    expect(arg?.imageCommon).toEqual({
      interpolation: 'auto',
      interpolationRules: [],
      fitUpscale: true
    });
    expect(arg?.manga).toEqual(mockSettings.manga);
  });

  it('補間を変更すると imageCommon だけ差し替えた全体 PUT になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('radio', { name: /^なしドットをそのまま拡大/ }));
    const arg = vi.mocked(api.putViewerSettings).mock.calls.at(-1)?.[0];
    expect(arg?.imageCommon).toEqual({
      interpolation: 'pixelated',
      interpolationRules: [],
      fitUpscale: false
    });
    // 全体 PUT なので他の設定を吹き飛ばさない
    expect(arg?.manga).toEqual(mockSettings.manga);
    expect(arg?.cg).toEqual(mockSettings.cg);
    expect(arg?.image).toEqual(mockSettings.image);
    expect(arg?.text).toEqual(mockSettings.text);
  });

  it('PSD ファイルを常に表示するトグルを表示し、既定は OFF', async () => {
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    expect(screen.getByRole('switch', { name: 'PSD ファイルを常に表示する' })).not.toBeChecked();
  });

  it('PSD ファイルを常に表示するを ON にすると localStorage に保存され、以後 ON のまま', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^左方向（右綴じ）/ })).toBeChecked()
    );
    await user.click(screen.getByRole('switch', { name: 'PSD ファイルを常に表示する' }));
    expect(screen.getByRole('switch', { name: 'PSD ファイルを常に表示する' })).toBeChecked();
    expect(localStorage.getItem('ta:viewer:psdAlwaysShow')).toBe('true');
    // 端末ローカル設定のためサーバー PUT は呼ばれない
    expect(api.putViewerSettings).not.toHaveBeenCalled();
  });

  it('サーバ応答に imageCommon が無くても補間ラジオは既定（滑らか）で選択済みになる', async () => {
    // 補完前の値を返す旧ビルドのサーバープロセスでもラジオが未選択にならないことを守る
    const { imageCommon: _omitted, ...withoutImageCommon } = mockSettings;
    vi.mocked(api.getViewerSettings).mockResolvedValue(withoutImageCommon as ViewerSettings);
    await act(async () => {
      render(<ViewerSettingsPanel />);
    });
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /^滑らかドットをぼかして補間/ })).toBeChecked()
    );
  });
});
