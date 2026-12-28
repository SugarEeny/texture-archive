import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeleteConfirmDialog } from './DeleteConfirmDialog';

describe('DeleteConfirmDialog', () => {
  it('open=false のとき非表示', async () => {
    await act(async () => {
      render(
        <DeleteConfirmDialog
          open={false}
          title='テストコンテンツ'
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );
    });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('open=true のときダイアログが表示される', async () => {
    await act(async () => {
      render(
        <DeleteConfirmDialog
          open={true}
          title='テストコンテンツ'
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );
    });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('title が表示される', async () => {
    await act(async () => {
      render(
        <DeleteConfirmDialog
          open={true}
          title='マイコンテンツ'
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );
    });
    expect(screen.getByText(/マイコンテンツ/)).toBeInTheDocument();
  });

  it('「ゴミ箱へ移動」クリックで onConfirm が呼ばれる', async () => {
    const onConfirm = vi.fn();
    await act(async () => {
      render(
        <DeleteConfirmDialog open={true} title='テスト' onConfirm={onConfirm} onCancel={vi.fn()} />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'ゴミ箱へ移動' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('「キャンセル」クリックで onCancel が呼ばれる', async () => {
    const onCancel = vi.fn();
    await act(async () => {
      render(
        <DeleteConfirmDialog open={true} title='テスト' onConfirm={vi.fn()} onCancel={onCancel} />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('selectedCount が設定されているときバッチ削除メッセージが表示される', async () => {
    await act(async () => {
      render(
        <DeleteConfirmDialog
          open={true}
          title=''
          selectedCount={5}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />
      );
    });
    expect(screen.getByText(/5 件/)).toBeInTheDocument();
  });

  // 断られた後は同じダイアログで理由を出す。もう一度「ゴミ箱へ移動」を押させない
  it('blocked があれば確認の代わりに「削除できません」を出す', async () => {
    const onCancel = vi.fn();
    await act(async () => {
      render(
        <DeleteConfirmDialog
          open={true}
          title='テストコンテンツ'
          blocked={{ message: '削除できません理由', titles: ['テストコンテンツ'] }}
          onConfirm={vi.fn()}
          onCancel={onCancel}
        />
      );
    });
    expect(screen.getByText('削除できません理由')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ゴミ箱へ移動' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
