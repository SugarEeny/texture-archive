import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UserRestrictionDialog } from './UserRestrictionDialog';
import type { ManagedUser } from '@/services/api';

vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({
    maturityRatings: [
      { id: 'all', name: '全年齢' },
      { id: 'r18', name: 'R18' }
    ]
  })
}));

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

const onOpenChange = vi.fn();
const onSubmit = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  onSubmit.mockResolvedValue(undefined);
});

const renderDialog = () =>
  render(
    <UserRestrictionDialog open onOpenChange={onOpenChange} target={TARGET} onSubmit={onSubmit} />
  );

describe('UserRestrictionDialog', () => {
  it('選んだレーティングと「未設定も見せる」を onSubmit へ渡す', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByLabelText('全年齢'));
    await user.click(screen.getByLabelText('レーティング未設定の作品も見せる'));
    await user.click(screen.getByRole('button', { name: '保存する' }));

    expect(onSubmit).toHaveBeenCalledWith({ maturityAllows: ['all'], allowUnratedContent: true });
  });

  it('成功したときはエラーを出さない', async () => {
    const user = userEvent.setup();
    renderDialog();
    await user.click(screen.getByRole('button', { name: '保存する' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // ページは成功したときだけ閉じるので、失敗したダイアログは開いたまま。
  // ページ上部のバナーはダイアログの裏に隠れて見えないため、ダイアログの中に出す
  describe('保存の失敗', () => {
    it('onSubmit が失敗したら、その文言を保存ボタンの上に role=alert で出し、閉じない', async () => {
      onSubmit.mockRejectedValueOnce(new Error('最後の管理者は降格・無効化・削除できません'));
      const user = userEvent.setup();
      renderDialog();
      await user.click(screen.getByRole('button', { name: '保存する' }));

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('最後の管理者は降格・無効化・削除できません');
      expect(alert).toHaveClass('text-xs', 'text-destructive');
      // 保存ボタンの上（DOM 順で前）に出る
      const save = screen.getByRole('button', { name: '保存する' });
      expect(Boolean(alert.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
        true
      );
      expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('失敗の後も保存ボタンは押し直せて、選んだ内容も残る', async () => {
      onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      renderDialog();
      await user.click(screen.getByLabelText('R18'));
      await user.click(screen.getByRole('button', { name: '保存する' }));
      await screen.findByRole('alert');

      expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
      expect(screen.getByLabelText('R18')).toBeChecked();
    });

    it('Error 以外で失敗したら「保存に失敗しました」を出す', async () => {
      onSubmit.mockRejectedValueOnce('boom');
      const user = userEvent.setup();
      renderDialog();
      await user.click(screen.getByRole('button', { name: '保存する' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('保存に失敗しました');
    });

    it('押し直して成功したら、前のエラーは消える', async () => {
      onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      renderDialog();
      await user.click(screen.getByRole('button', { name: '保存する' }));
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: '保存する' }));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });

    it('閉じる操作（キャンセル）でエラーを消し、onOpenChange(false) を親へ伝える', async () => {
      onSubmit.mockRejectedValueOnce(new Error('失敗した'));
      const user = userEvent.setup();
      renderDialog();
      await user.click(screen.getByRole('button', { name: '保存する' }));
      await screen.findByRole('alert');

      await user.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
