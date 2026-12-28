import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterDialogFooter } from './MasterDialogFooter';
import type { MasterDialogActions } from './types';

const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

const REASON = '34件の作品で使用中のため削除できません';

function renderFooter(
  props: {
    actions?: MasterDialogActions;
    saveDisabled?: boolean;
    saveLabel?: string;
    onCancel?: () => void;
    onSave?: () => void;
  } = {}
) {
  const onCancel = props.onCancel ?? vi.fn();
  const onSave = props.onSave ?? vi.fn();
  render(<MasterDialogFooter {...props} onCancel={onCancel} onSave={onSave} />);
  return { onCancel, onSave };
}

/** キャンセル・保存を包む行（ボタン群の親の親）。左右の寄せはこの行の justify-* が決める */
function footerRow() {
  return screen.getByRole('button', { name: 'キャンセル' }).parentElement!
    .parentElement as HTMLElement;
}

const follows = (a: Node, b: Node) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('MasterDialogFooter', () => {
  describe('キャンセル・保存（既存の footer と同じ振る舞い）', () => {
    it('「キャンセル」「保存する」が出て、それぞれ onCancel / onSave を呼ぶ', async () => {
      const user = setupUser();
      const { onCancel, onSave } = renderFooter();
      await user.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(onCancel).toHaveBeenCalledOnce();
      expect(onSave).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: '保存する' }));
      expect(onSave).toHaveBeenCalledOnce();
    });

    it('saveDisabled のとき保存だけが無効で、キャンセルは押せる', async () => {
      const user = setupUser();
      const { onCancel, onSave } = renderFooter({ saveDisabled: true });
      expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
      await user.click(screen.getByRole('button', { name: '保存する' }));
      expect(onSave).not.toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('saveLabel で保存ボタンの文言を変えられる', () => {
      renderFooter({ saveLabel: '作成する' });
      expect(screen.getByRole('button', { name: '作成する' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '保存する' })).not.toBeInTheDocument();
    });
  });

  describe('actions が無いとき', () => {
    it('従来どおり右寄せで、左に何も足さない', () => {
      renderFooter();
      const row = footerRow();
      expect(row).toHaveClass('justify-end');
      expect(row).not.toHaveClass('justify-between');
      // ボタン群だけ（左の枠を作らない）
      expect(row.children).toHaveLength(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('actions が空オブジェクトでも同じ', () => {
      renderFooter({ actions: {} });
      expect(footerRow()).toHaveClass('justify-end');
      expect(footerRow().children).toHaveLength(1);
    });
  });

  describe('削除ボタンの直置き（menu が無く delete だけ）', () => {
    it('左に「削除」が出て、押すと onDelete が呼ばれる', async () => {
      const user = setupUser();
      const onDelete = vi.fn();
      renderFooter({ actions: { delete: { onDelete } } });
      const del = screen.getByRole('button', { name: '削除' });
      expect(del).toHaveAttribute('type', 'button');
      expect(del).toHaveClass('text-destructive');
      expect(del.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      expect(footerRow()).toHaveClass('justify-between');
      // 左（削除）→ 右（キャンセル・保存）の順
      expect(follows(del, screen.getByRole('button', { name: 'キャンセル' }))).toBe(true);
      await user.click(del);
      expect(onDelete).toHaveBeenCalledOnce();
    });

    it('「その他の操作」は出ない', () => {
      renderFooter({ actions: { delete: { onDelete: vi.fn() } } });
      expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    });

    it('menu が空配列なら直置きのまま', () => {
      renderFooter({ actions: { menu: [], delete: { onDelete: vi.fn() } } });
      expect(screen.getByRole('button', { name: '削除' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    });

    it('理由が無ければ有効で、理由の文も describedby も出ない', () => {
      renderFooter({ actions: { delete: { onDelete: vi.fn() } } });
      const del = screen.getByRole('button', { name: '削除' });
      expect(del).toBeEnabled();
      expect(del).not.toHaveAttribute('aria-describedby');
    });

    it('disabledReason があれば無効になり、理由がフッター上の 1 行で describedby に結ばれる', async () => {
      const user = setupUser();
      const onDelete = vi.fn();
      renderFooter({ actions: { delete: { onDelete, disabledReason: REASON } } });
      const del = screen.getByRole('button', { name: '削除' });
      expect(del).toBeDisabled();
      expect(del).toHaveAccessibleDescription(REASON);
      const reason = screen.getByText(REASON);
      expect(reason).toHaveClass('text-xs', 'text-muted-foreground');
      // ボタンの行より上（フッターの上の 1 行）
      expect(follows(reason, del)).toBe(true);
      // 理由はエラーではないので alert にしない
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      await user.click(del);
      expect(onDelete).not.toHaveBeenCalled();
    });
  });

  describe('menu があるとき', () => {
    const menu = [{ label: '統合…', onSelect: vi.fn() }];

    it('左が「⋯」に切り替わり、直置きの削除ボタンは出ない', () => {
      renderFooter({ actions: { menu, delete: { onDelete: vi.fn() } } });
      const more = screen.getByRole('button', { name: 'その他の操作' });
      expect(more).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
      expect(footerRow()).toHaveClass('justify-between');
      expect(follows(more, screen.getByRole('button', { name: 'キャンセル' }))).toBe(true);
    });

    it('削除は「⋯」の中の項目になり、選ぶと onDelete が呼ばれる', async () => {
      const user = setupUser();
      const onDelete = vi.fn();
      renderFooter({ actions: { menu, delete: { onDelete } } });
      await user.click(screen.getByRole('button', { name: 'その他の操作' }));
      await user.click(await screen.findByRole('menuitem', { name: '削除' }));
      expect(onDelete).toHaveBeenCalledOnce();
    });

    // 理由はメニューの項目の中に出すので、フッターの上の 1 行と二重にしない
    it('削除できない理由はメニューの中だけに出て、フッター上の 1 行には出ない', async () => {
      const user = setupUser();
      renderFooter({ actions: { menu, delete: { onDelete: vi.fn(), disabledReason: REASON } } });
      expect(screen.queryByText(REASON)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'その他の操作' }));
      const item = await screen.findByRole('menuitem', { name: /削除/ });
      expect(within(item).getByText(REASON)).toBeInTheDocument();
    });

    it('delete が無くても menu だけで「⋯」が出る', () => {
      renderFooter({ actions: { menu } });
      expect(screen.getByRole('button', { name: 'その他の操作' })).toBeInTheDocument();
    });
  });

  describe('error', () => {
    it('role=alert でフッターのボタンの上に出る（text-xs text-destructive）', () => {
      renderFooter({ actions: { error: '最後の管理者は外せません' } });
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('最後の管理者は外せません');
      expect(alert).toHaveClass('text-xs', 'text-destructive');
      expect(follows(alert, screen.getByRole('button', { name: '保存する' }))).toBe(true);
    });

    it('null / 未指定 / 空文字なら出ない', () => {
      const { rerender } = render(
        <MasterDialogFooter actions={{ error: null }} onCancel={vi.fn()} onSave={vi.fn()} />
      );
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      rerender(<MasterDialogFooter actions={{ error: '' }} onCancel={vi.fn()} onSave={vi.fn()} />);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('error だけで左の副操作は無いので、右寄せのまま', () => {
      renderFooter({ actions: { error: '失敗しました' } });
      expect(footerRow()).toHaveClass('justify-end');
    });

    // 理由は静的な説明、エラーは今の操作の結果。新しい結果のほうを先に見せ、
    // 理由は説明している削除ボタンのすぐ上に置く
    it('理由とエラーが両方あるときは、エラー → 理由 → ボタン行の順', () => {
      renderFooter({
        actions: {
          delete: { onDelete: vi.fn(), disabledReason: REASON },
          error: '別の操作に失敗しました'
        }
      });
      const alert = screen.getByRole('alert');
      const reason = screen.getByText(REASON);
      expect(follows(alert, reason)).toBe(true);
      expect(follows(reason, screen.getByRole('button', { name: '削除' }))).toBe(true);
    });
  });
});
