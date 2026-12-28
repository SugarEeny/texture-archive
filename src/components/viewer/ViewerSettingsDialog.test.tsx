import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { ViewerSettingsDialog } from './ViewerSettingsDialog';
import type { ViewerSurfaceSettings } from '../../types/viewer';
import type { PageQualityMode } from '../../types/pageQuality';

const defaultSettings: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 0,
  pageMode: 'paged'
};

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  settings: defaultSettings,
  onUpdateSettings: vi.fn(),
  pageQualityMode: 'auto' as PageQualityMode,
  onChangePageQualityMode: vi.fn(),
  interpolation: {
    mode: 'auto' as const,
    ruleTagLabel: null,
    onChange: vi.fn()
  },
  fitUpscale: {
    enabled: false,
    onChange: vi.fn()
  },
  contentDirection: {
    value: null as 'rtl' | 'ltr' | null,
    onChange: vi.fn()
  }
};

describe('ViewerSettingsDialog', () => {
  it('open=false のときコンテンツを表示しない', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} open={false} />);
    });
    expect(screen.queryByText('向き')).not.toBeInTheDocument();
  });

  it('open=true のとき設定項目が表示される', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.getByText('読み進む方向')).toBeInTheDocument();
    expect(screen.getByText('画像レイアウト')).toBeInTheDocument();
  });

  it('フルスクリーンボタンが存在しない', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.queryByText('全画面')).not.toBeInTheDocument();
    expect(screen.queryByText('全画面解除')).not.toBeInTheDocument();
  });

  it('閉じるボタンが表示される', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.getByTitle('閉じる')).toBeInTheDocument();
  });

  it('閉じるボタンクリックで onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} onOpenChange={onOpenChange} />);
    });
    fireEvent.click(screen.getByTitle('閉じる'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('imageGap 値が表示される', async () => {
    await act(async () => {
      render(
        <ViewerSettingsDialog {...defaultProps} settings={{ ...defaultSettings, imageGap: 16 }} />
      );
    });
    expect(screen.getByText('画像間余白')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton')).toHaveValue(16);
  });

  it('画質セクションが表示される', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.getByText('画質')).toBeInTheDocument();
  });

  it('画質ラジオで現在の選択値（自動）が選択状態', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} pageQualityMode='auto' />);
    });
    expect(screen.getByRole('radio', { name: /^自動/ })).toBeChecked();
  });

  it('画質ラジオで現在の選択値（オリジナル）が選択状態', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} pageQualityMode='original' />);
    });
    expect(screen.getByRole('radio', { name: /^オリジナル/ })).toBeChecked();
  });
});

describe('ViewerSettingsDialog（全体表示の引き伸ばし）', () => {
  it('トグルを表示し、保存されないことを注記する', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.getByRole('switch', { name: '全体表示で引き伸ばす' })).not.toBeChecked();
    expect(screen.getByText(/ここでの変更は保存されません/)).toBeInTheDocument();
  });

  it('切り替えると onChange に渡る', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} fitUpscale={{ enabled: false, onChange }} />);
    });
    fireEvent.click(screen.getByRole('switch', { name: '全体表示で引き伸ばす' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('ViewerSettingsDialog（拡大時の補間）', () => {
  it('補間の2択を表示し、選択中の値がチェックされる', async () => {
    await act(async () => {
      render(
        <ViewerSettingsDialog
          {...defaultProps}
          interpolation={{ mode: 'pixelated', ruleTagLabel: null, onChange: vi.fn() }}
        />
      );
    });
    expect(screen.getByText('拡大時の補間')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^なし/ })).toBeChecked();
  });

  it('縮小時は効かないことを注記する', async () => {
    await act(async () => {
      render(<ViewerSettingsDialog {...defaultProps} />);
    });
    expect(screen.getByText(/縮小して表示している間は常に滑らか/)).toBeInTheDocument();
  });

  // ルール適用中でも「一時的に切り替えて見比べる」ができないと困るので、
  // disabled にはせず注記だけを出す（disabled にすると ChoiceCardGroup は description も食う）
  it('タグルール適用中は出どころを注記しつつ、操作は可能なままにする', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(
        <ViewerSettingsDialog
          {...defaultProps}
          interpolation={{ mode: 'pixelated', ruleTagLabel: 'ピクセルアート', onChange }}
        />
      );
    });
    expect(screen.getByText(/タグ「ピクセルアート」のルールで自動適用中/)).toBeInTheDocument();
    expect(screen.getByText(/この作品を開いている間だけ有効/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /^滑らか/ }));
    expect(onChange).toHaveBeenCalledWith('auto');
  });
});

describe('ViewerSettingsDialog（作品の綴じ方向）', () => {
  it('現在値でフィールドが表示される', async () => {
    await act(async () => {
      render(
        <ViewerSettingsDialog
          {...defaultProps}
          contentDirection={{ value: 'rtl', onChange: vi.fn() }}
        />
      );
    });
    expect(screen.getByText('この作品の綴じ方向')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^右綴じ/ })).toBeChecked();
  });

  it('変更すると contentDirection.onChange に届く', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(
        <ViewerSettingsDialog {...defaultProps} contentDirection={{ value: null, onChange }} />
      );
    });
    fireEvent.click(screen.getByText('左綴じ'));
    expect(onChange).toHaveBeenCalledWith('ltr');
  });
});
