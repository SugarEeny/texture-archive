import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SeriesFormDialog } from './SeriesFormDialog';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'シリーズを追加',
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('SeriesFormDialog', () => {
  it('open=false のときコンテンツが表示されない', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} open={false} />);
    });
    expect(screen.queryByText('シリーズを追加')).not.toBeInTheDocument();
  });

  it('タイトルが空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('タイトルを入力すると保存ボタンが有効になる', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('シリーズタイトル'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存ボタンクリックで onSubmit が title とともに呼ばれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('シリーズタイトル'), 'テスト');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ title: 'テスト' });
  });

  it('initialValues がある場合タイトルが初期値に設定される', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} initialValues={{ title: '既存タイトル' }} />);
    });
    expect(screen.getByDisplayValue('既存タイトル')).toBeInTheDocument();
  });

  it('initialValues から変更があるとフィールドにオレンジ枠が表示される', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} initialValues={{ title: '旧タイトル' }} />);
    });
    const input = screen.getByDisplayValue('旧タイトル');
    await userEvent.clear(input);
    await userEvent.type(input, '新タイトル');
    expect(input.className).toContain('border-warning');
  });

  it('リセットボタンで initialValues に戻る', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} initialValues={{ title: '旧タイトル' }} />);
    });
    const input = screen.getByDisplayValue('旧タイトル');
    await userEvent.clear(input);
    await userEvent.type(input, '新タイトル');
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(screen.getByDisplayValue('旧タイトル')).toBeInTheDocument();
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} initialValues={{ title: '既存' }} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });
});

describe('SeriesFormDialog の別名', () => {
  it('別名欄がタイトルの直後にある', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} />);
    });
    const labels = Array.from(document.querySelectorAll('label')).map((el) => el.textContent);
    expect(labels).toEqual(['タイトル', '別名']);
  });

  it('既存の別名がチップで初期表示される', async () => {
    await act(async () => {
      render(
        <SeriesFormDialog
          {...defaultProps}
          initialValues={{ title: '既存', aliases: ['べつめい'] }}
        />
      );
    });
    expect(screen.getByText('べつめい')).toBeInTheDocument();
  });

  it('別名だけ変えても（他が未変更でも）保存ボタンが有効になる', async () => {
    const user = userEvent.setup();
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} initialValues={{ title: '既存' }} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.type(screen.getByLabelText('別名を追加'), 'べつめい{Enter}');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存で aliases が送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('シリーズタイトル'), 'テスト');
    await user.type(screen.getByLabelText('別名を追加'), 'べつめい{Enter}');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ title: 'テスト', aliases: ['べつめい'] });
  });

  it('別名を触らなければ aliases を送らない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    await act(async () => {
      render(
        <SeriesFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          initialValues={{ title: '既存', aliases: ['べつめい'] }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('シリーズタイトル'), '改');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ title: '既存改' });
  });

  it('保存に失敗すると409の文言が表示され、入力は保持される', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('その名前は別名として登録されています'));
    const user = userEvent.setup();
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await user.type(screen.getByPlaceholderText('シリーズタイトル'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    expect(await screen.findByText('その名前は別名として登録されています')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('シリーズタイトル')).toHaveValue('テスト');
  });

  // 統合・削除などはページが決め、フッター（「⋯」/ 削除ボタン）へ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ「⋯」も削除ボタンも出ない', async () => {
    await act(async () => {
      render(<SeriesFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.menu を渡すと「⋯」が出て、項目を選ぶと onSelect が呼ばれる', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <SeriesFormDialog
          {...defaultProps}
          actions={{ menu: [{ label: '統合…', onSelect }], delete: { onDelete: vi.fn() } }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合…' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  // 保存の失敗（自前 state）と操作の失敗（actions.error）は別のスロット。両方出てよい
  it('actions.error は保存の失敗とは別に出る', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('その名前は別名として登録されています'));
    const user = userEvent.setup();
    await act(async () => {
      render(
        <SeriesFormDialog
          {...defaultProps}
          onSubmit={onSubmit}
          actions={{ delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }}
        />
      );
    });
    await user.type(screen.getByPlaceholderText('シリーズタイトル'), 'テスト');
    await user.click(screen.getByRole('button', { name: '保存する' }));
    await screen.findByText('その名前は別名として登録されています');
    expect(screen.getAllByRole('alert').map((a) => a.textContent)).toEqual([
      'その名前は別名として登録されています',
      '削除に失敗しました'
    ]);
  });
});
