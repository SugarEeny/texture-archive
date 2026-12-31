import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagCategoryFormDialog } from './TagCategoryFormDialog';

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'カテゴリーを追加',
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('TagCategoryFormDialog', () => {
  it('open=false のときコンテンツが表示されない', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} open={false} />);
    });
    expect(screen.queryByText('カテゴリーを追加')).not.toBeInTheDocument();
  });

  it('名前が空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('名前を入力すると保存ボタンが有効になる', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('カテゴリー名'), 'テスト');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存ボタンクリックで onSubmit が name とともに呼ばれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('カテゴリー名'), 'キャラクター');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: 'キャラクター', autoSplit: false });
  });

  it('「キャラと分けて付ける」を あり にすると、名前がそのままでも保存でき、印が渡る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <TagCategoryFormDialog
          {...defaultProps}
          initialValues={{ name: '衣装', autoSplit: false }}
          onSubmit={onSubmit}
        />
      );
    });
    const field = within(screen.getByRole('radiogroup', { name: 'キャラと分けて付ける' }));
    expect(field.getByRole('radio', { name: 'なし' })).toBeChecked();
    await userEvent.click(field.getByRole('radio', { name: 'あり' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith({ name: '衣装', autoSplit: true });
  });

  it('追加した後は、次の追加に前の印を持ち越さない', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('カテゴリー名'), '衣装');
    await userEvent.click(screen.getByRole('radio', { name: 'あり' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'なし' })).toBeChecked());
  });

  it('initialValues がある場合名前が初期値に設定される', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} initialValues={{ name: '既存カテゴリ' }} />);
    });
    expect(screen.getByDisplayValue('既存カテゴリ')).toBeInTheDocument();
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} initialValues={{ name: '既存' }} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  // 削除・失敗理由はページが決め、フッターへ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ削除ボタンは出ない', async () => {
    await act(async () => {
      render(<TagCategoryFormDialog {...defaultProps} initialValues={{ name: '既存' }} />);
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.delete を渡すと削除ボタンが出て、押すと onDelete が呼ばれる', async () => {
    const onDelete = vi.fn();
    await act(async () => {
      render(
        <TagCategoryFormDialog
          {...defaultProps}
          initialValues={{ name: '既存' }}
          actions={{ delete: { onDelete } }}
        />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('actions.error はダイアログの中に role=alert で出る', async () => {
    await act(async () => {
      render(
        <TagCategoryFormDialog
          {...defaultProps}
          initialValues={{ name: '既存' }}
          actions={{ delete: { onDelete: vi.fn() }, error: '削除に失敗しました' }}
        />
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent('削除に失敗しました');
  });
});
