import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UserFormDialog } from './UserFormDialog';
import type { ManagedUser } from '@/services/api';

const TARGET: ManagedUser = {
  id: 'u1',
  username: 'alice',
  role: 'user',
  disabledAt: null,
  maturityAllows: [],
  allowUnratedContent: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'ユーザーを編集',
  target: TARGET,
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('UserFormDialog', () => {
  it('編集では既存のユーザー名が入り、変更するまで保存できない', async () => {
    await act(async () => {
      render(<UserFormDialog {...defaultProps} />);
    });
    expect(screen.getByDisplayValue('alice')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  // 視聴制限・有効化/無効化・削除などはページが決め、フッター（「⋯」）へ素通しされる（EntityFormDialog の actions）
  it('actions を渡さなければ「⋯」も削除ボタンも出ない', async () => {
    await act(async () => {
      render(<UserFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });

  it('actions.menu を渡すと「⋯」が出て、項目を選ぶと onSelect が呼ばれる', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const onSelect = vi.fn();
    await act(async () => {
      render(
        <UserFormDialog
          {...defaultProps}
          actions={{ menu: [{ label: '無効化', onSelect }], delete: { onDelete: vi.fn() } }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '無効化' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('actions.error はダイアログの中に role=alert で出る', async () => {
    await act(async () => {
      render(
        <UserFormDialog
          {...defaultProps}
          actions={{
            delete: { onDelete: vi.fn() },
            error: '最後の管理者は降格・無効化・削除できません'
          }}
        />
      );
    });
    expect(screen.getByRole('alert')).toHaveTextContent(
      '最後の管理者は降格・無効化・削除できません'
    );
  });

  // 自分自身の権限を変えると、管理権限を失って締め出される。サーバーも 409 で止めるが、UI でも変えられなくする
  describe('自分自身を編集するとき（isSelf）', () => {
    const SELF_NOTE = '自分自身の権限は変更できません';

    it('権限の select は無効で、欄の下に理由が出る', async () => {
      await act(async () => {
        render(<UserFormDialog {...defaultProps} isSelf />);
      });
      expect(screen.getByRole('combobox')).toBeDisabled();
      expect(screen.getByText(SELF_NOTE)).toHaveClass('text-xs', 'text-muted-foreground');
    });

    it('他の項目（ユーザー名）は変えて保存でき、権限は今の値のまま送られる', async () => {
      defaultProps.onSubmit.mockClear();
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} target={{ ...TARGET, role: 'admin' }} isSelf />);
      });
      await user.type(screen.getByDisplayValue('alice'), '2');
      await user.click(screen.getByRole('button', { name: '保存する' }));

      expect(defaultProps.onSubmit).toHaveBeenCalledWith({ username: 'alice2', role: 'admin' });
    });

    it('他人を編集するとき（isSelf なし）は権限を変えられ、理由の文も出ない', async () => {
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      expect(screen.getByRole('combobox')).toBeEnabled();
      expect(screen.queryByText(SELF_NOTE)).not.toBeInTheDocument();
    });

    it('追加（target なし）では isSelf を渡しても権限は変えられる', async () => {
      await act(async () => {
        render(<UserFormDialog {...defaultProps} target={undefined} title='ユーザーを追加' />);
      });
      expect(screen.getByRole('combobox')).toBeEnabled();
    });
  });

  // 保存の失敗（最後の管理者の降格が 409 等）。ダイアログは開いたままなので、ページ上部のバナーは裏に隠れて見えない。
  // だからダイアログの中（フィールドの下・ボタンの上）に出す
  describe('保存の失敗', () => {
    beforeEach(() => {
      defaultProps.onOpenChange.mockClear();
      defaultProps.onSubmit.mockReset();
      defaultProps.onSubmit.mockResolvedValue(undefined);
    });

    /** ユーザー名を変えて「保存する」を押す（編集は変更するまで保存できない） */
    async function editAndSave(user: ReturnType<typeof userEvent.setup>) {
      await user.type(screen.getByDisplayValue('alice'), '2');
      await user.click(screen.getByRole('button', { name: '保存する' }));
    }

    it('onSubmit が失敗したら、その文言をダイアログの中に role=alert で出し、閉じない', async () => {
      defaultProps.onSubmit.mockRejectedValueOnce(
        new Error('最後の管理者は降格・無効化・削除できません')
      );
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      await editAndSave(user);

      expect(await screen.findByRole('alert')).toHaveTextContent(
        '最後の管理者は降格・無効化・削除できません'
      );
      expect(defaultProps.onOpenChange).not.toHaveBeenCalled();
    });

    it('失敗しても入力は残る（直して押し直せる）', async () => {
      defaultProps.onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      await editAndSave(user);
      await screen.findByRole('alert');

      expect(screen.getByDisplayValue('alice2')).toBeInTheDocument();
      // 押し直せる（保存ボタンが無効のままにならない）
      expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
    });

    it('Error 以外で失敗したら「ユーザーの保存に失敗しました」を出す', async () => {
      defaultProps.onSubmit.mockRejectedValueOnce('boom');
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      await editAndSave(user);

      expect(await screen.findByRole('alert')).toHaveTextContent('ユーザーの保存に失敗しました');
    });

    it('押し直して成功したら、前のエラーは消える', async () => {
      defaultProps.onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      await editAndSave(user);
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: '保存する' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });

    it('閉じる操作（キャンセル）でエラーを消し、onOpenChange(false) を親へ伝える', async () => {
      defaultProps.onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      await act(async () => {
        render(<UserFormDialog {...defaultProps} />);
      });
      await editAndSave(user);
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
