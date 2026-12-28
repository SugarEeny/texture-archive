import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerTypeSettingsFields } from './ViewerTypeSettingsFields';
import type { ViewerSurfaceSettings } from '../../types/viewer';

const settings: ViewerSurfaceSettings = {
  direction: 'ltr',
  layout: 'single',
  imageGap: 16,
  pageMode: 'paged'
};

describe('ViewerTypeSettingsFields', () => {
  it('ページ送り・レイアウトと画像間余白（値/補足）を表示する', async () => {
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={vi.fn()} />);
    });
    expect(screen.getByText('読み進む方向')).toBeInTheDocument();
    expect(screen.getByText('画像レイアウト')).toBeInTheDocument();
    expect(screen.getByText('横書きの書籍用 次のページは右')).toBeInTheDocument();
    expect(screen.getByText('画像間余白')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton')).toHaveValue(16);
    expect(screen.getByText('見開き・縦読み時に使用')).toBeInTheDocument();
  });

  it('direction=ltr のとき「右方向（左綴じ）」が選択状態', async () => {
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={vi.fn()} />);
    });
    expect(screen.getByRole('radio', { name: /^右方向（左綴じ）/ })).toBeChecked();
  });

  it('direction=ttb のとき「下方向（縦読み）」が選択状態', async () => {
    await act(async () => {
      render(
        <ViewerTypeSettingsFields
          settings={{ ...settings, direction: 'ttb' }}
          onUpdateSettings={vi.fn()}
        />
      );
    });
    expect(screen.getByRole('radio', { name: /^下方向（縦読み）/ })).toBeChecked();
  });

  it('direction=ttb のとき「ページ送り」/「スクロール」ラジオが表示される', async () => {
    await act(async () => {
      render(
        <ViewerTypeSettingsFields
          settings={{ ...settings, direction: 'ttb', pageMode: 'paged' }}
          onUpdateSettings={vi.fn()}
        />
      );
    });
    expect(screen.getByText('ページ送り方式')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^ページ送り/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^スクロール/ })).toBeInTheDocument();
  });

  it('direction=ttb, pageMode=scroll のとき「スクロール」が選択状態', async () => {
    await act(async () => {
      render(
        <ViewerTypeSettingsFields
          settings={{ ...settings, direction: 'ttb', pageMode: 'scroll' }}
          onUpdateSettings={vi.fn()}
        />
      );
    });
    expect(screen.getByRole('radio', { name: /^スクロール/ })).toBeChecked();
  });

  it('横方向（ltr/rtl）のとき「ページ送り方式」ラジオは表示されない', async () => {
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={vi.fn()} />);
    });
    expect(screen.queryByText('ページ送り方式')).not.toBeInTheDocument();
  });

  it('＋ボタンで余白が +1 される', async () => {
    const onUpdateSettings = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={onUpdateSettings} />);
    });
    await user.click(screen.getByRole('button', { name: '画像間余白を増やす' }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ ...settings, imageGap: 17 });
  });

  it('−ボタンで余白が -1 される', async () => {
    const onUpdateSettings = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={onUpdateSettings} />);
    });
    await user.click(screen.getByRole('button', { name: '画像間余白を減らす' }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ ...settings, imageGap: 15 });
  });

  it('数値入力で直接設定し 0-64 にクランプされる', async () => {
    const onUpdateSettings = vi.fn();
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={onUpdateSettings} />);
    });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } });
    expect(onUpdateSettings).toHaveBeenCalledWith({ ...settings, imageGap: 64 });
  });

  it('direction=ttb のとき画像レイアウトが無効化され注記が出る', async () => {
    await act(async () => {
      render(
        <ViewerTypeSettingsFields
          settings={{ ...settings, direction: 'ttb' }}
          onUpdateSettings={vi.fn()}
        />
      );
    });
    expect(screen.getByText('縦読み時は利用できません')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^単ページ/ })).toBeDisabled();
  });

  it('横方向のとき画像レイアウトは有効で注記が出ない', async () => {
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={vi.fn()} />);
    });
    expect(screen.queryByText('縦読み時は利用できません')).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^単ページ/ })).toBeEnabled();
  });

  it('境界(0/64)でボタンが無効化される', async () => {
    const { rerender } = render(
      <ViewerTypeSettingsFields
        settings={{ ...settings, imageGap: 0 }}
        onUpdateSettings={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '画像間余白を減らす' })).toBeDisabled();
    rerender(
      <ViewerTypeSettingsFields
        settings={{ ...settings, imageGap: 64 }}
        onUpdateSettings={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: '画像間余白を増やす' })).toBeDisabled();
  });

  it('directionSource 省略時は「ユーザー設定」が選択状態', async () => {
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={vi.fn()} />);
    });
    expect(screen.getByText('綴じ方向の優先')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^ユーザー設定/ })).toBeChecked();
  });

  it('directionSource=content のとき「作品の設定」が選択状態', async () => {
    await act(async () => {
      render(
        <ViewerTypeSettingsFields
          settings={{ ...settings, directionSource: 'content' }}
          onUpdateSettings={vi.fn()}
        />
      );
    });
    expect(screen.getByRole('radio', { name: /^作品の設定/ })).toBeChecked();
  });

  it('「作品の設定」を選ぶと directionSource 付きで onUpdateSettings が呼ばれ、他のフィールドは維持される', async () => {
    const onUpdateSettings = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerTypeSettingsFields settings={settings} onUpdateSettings={onUpdateSettings} />);
    });
    await user.click(screen.getByText('作品の設定'));
    expect(onUpdateSettings).toHaveBeenCalledWith({ ...settings, directionSource: 'content' });
  });
});
