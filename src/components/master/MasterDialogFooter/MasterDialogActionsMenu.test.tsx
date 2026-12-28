import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Merge, Shuffle } from 'lucide-react';
import { MasterDialogActionsMenu } from './MasterDialogActionsMenu';
import type { MasterDialogActions } from './types';

// Radix の DropdownMenu は pointer-events の検査に引っかかるため、既存のダイアログ内メニューと同じ設定にする
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

const REASON = '34件の作品で使用中のため削除できません';

function renderMenu(actions: Pick<MasterDialogActions, 'menu' | 'delete'>) {
  return render(<MasterDialogActionsMenu actions={actions} />);
}

async function openMenu(user: ReturnType<typeof setupUser>) {
  await user.click(screen.getByRole('button', { name: 'その他の操作' }));
  return screen.findByRole('menu');
}

describe('MasterDialogActionsMenu', () => {
  describe('トリガー', () => {
    it('「その他の操作」の icon ボタンで、開くまでメニューは出ない', () => {
      renderMenu({ menu: [{ label: '統合…', onSelect: vi.fn() }] });
      const trigger = screen.getByRole('button', { name: 'その他の操作' });
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });

    // 編集ダイアログのフッターはフォームの中に置かれる。押してフォームが送信されると保存になってしまう
    it('フォームの中に置いても送信しない（type=button）', async () => {
      const user = setupUser();
      const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <MasterDialogActionsMenu actions={{ menu: [{ label: '統合…', onSelect: vi.fn() }] }} />
        </form>
      );
      const trigger = screen.getByRole('button', { name: 'その他の操作' });
      expect(trigger).toHaveAttribute('type', 'button');
      await user.click(trigger);
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('menu も delete も無ければ何も描画しない', () => {
      const { container } = renderMenu({});
      expect(container).toBeEmptyDOMElement();
    });
  });

  describe('menu 項目', () => {
    it('開くと渡した順に項目が並ぶ', async () => {
      const user = setupUser();
      renderMenu({
        menu: [
          { label: '統合…', onSelect: vi.fn() },
          { label: '統合・分割…', onSelect: vi.fn() }
        ]
      });
      await openMenu(user);
      const items = screen.getAllByRole('menuitem');
      expect(items.map((el) => el.textContent)).toEqual(['統合…', '統合・分割…']);
    });

    it('icon を渡した項目だけアイコンが付く（装飾なので aria-hidden）', async () => {
      const user = setupUser();
      renderMenu({
        menu: [
          { label: '統合…', icon: Merge, onSelect: vi.fn() },
          { label: '分割…', onSelect: vi.fn() }
        ]
      });
      await openMenu(user);
      const withIcon = screen.getByRole('menuitem', { name: '統合…' }).querySelector('svg');
      expect(withIcon).not.toBeNull();
      expect(withIcon).toHaveAttribute('aria-hidden', 'true');
      expect(screen.getByRole('menuitem', { name: '分割…' }).querySelector('svg')).toBeNull();
    });

    it('項目を選ぶと onSelect が呼ばれ、メニューは閉じる', async () => {
      const user = setupUser();
      const onSelect = vi.fn();
      const other = vi.fn();
      renderMenu({
        menu: [
          { label: '統合…', icon: Shuffle, onSelect },
          { label: '分割…', onSelect: other }
        ]
      });
      await openMenu(user);
      await user.click(screen.getByRole('menuitem', { name: '統合…' }));
      expect(onSelect).toHaveBeenCalledOnce();
      expect(other).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    });

    it('キーボードだけでも開いて選べる', async () => {
      const user = setupUser();
      const onSelect = vi.fn();
      renderMenu({ menu: [{ label: '統合…', onSelect }] });
      screen.getByRole('button', { name: 'その他の操作' }).focus();
      await user.keyboard('{Enter}');
      await screen.findByRole('menu');
      await user.keyboard('{Enter}');
      expect(onSelect).toHaveBeenCalledOnce();
    });

    // UnifiedModal のカード（z-[70]）と backdrop（z-[60]）より手前に開かないと、
    // メニューが背後に隠れ、次のクリックが backdrop に当たってダイアログごと閉じる
    it('メニュー本体は UnifiedModal より手前（z-[80]）に開く', async () => {
      const user = setupUser();
      renderMenu({ menu: [{ label: '統合…', onSelect: vi.fn() }] });
      const menu = await openMenu(user);
      expect(menu).toHaveClass('z-[80]');
    });
  });

  describe('削除項目', () => {
    it('delete が無ければ区切り線も「削除」項目も出ない', async () => {
      const user = setupUser();
      renderMenu({ menu: [{ label: '統合…', onSelect: vi.fn() }] });
      await openMenu(user);
      expect(screen.queryByRole('separator')).not.toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: /削除/ })).not.toBeInTheDocument();
    });

    it('menu の項目の後ろ、区切り線の下に destructive の「削除」が出る', async () => {
      const user = setupUser();
      renderMenu({
        menu: [{ label: '統合…', onSelect: vi.fn() }],
        delete: { onDelete: vi.fn() }
      });
      await openMenu(user);
      const merge = screen.getByRole('menuitem', { name: '統合…' });
      const separator = screen.getByRole('separator');
      const del = screen.getByRole('menuitem', { name: '削除' });
      expect(del).toHaveAttribute('data-variant', 'destructive');
      expect(del.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
      const follows = (a: Node, b: Node) =>
        Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(follows(merge, separator)).toBe(true);
      expect(follows(separator, del)).toBe(true);
    });

    it('「削除」を選ぶと onDelete が呼ばれ、メニューは閉じる', async () => {
      const user = setupUser();
      const onDelete = vi.fn();
      renderMenu({ menu: [{ label: '統合…', onSelect: vi.fn() }], delete: { onDelete } });
      await openMenu(user);
      await user.click(screen.getByRole('menuitem', { name: '削除' }));
      expect(onDelete).toHaveBeenCalledOnce();
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    });

    it('menu が空で delete だけなら、区切り線なしで「削除」だけが並ぶ', async () => {
      const user = setupUser();
      renderMenu({ delete: { onDelete: vi.fn() } });
      await openMenu(user);
      expect(screen.queryByRole('separator')).not.toBeInTheDocument();
      expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['削除']);
    });
  });

  describe('削除できないとき（disabledReason）', () => {
    function renderBlocked(onDelete = vi.fn()) {
      renderMenu({
        menu: [{ label: '統合…', onSelect: vi.fn() }],
        delete: { onDelete, disabledReason: REASON }
      });
      return onDelete;
    }

    // Radix の disabled にするとキーボードで止まれず、理由が読み上げられない
    it('Radix の disabled ではなく aria-disabled にし、理由を項目の中の文で出す', async () => {
      const user = setupUser();
      renderBlocked();
      await openMenu(user);
      const del = screen.getByRole('menuitem', { name: new RegExp(`削除.*${REASON}`) });
      expect(del).toHaveAttribute('aria-disabled', 'true');
      expect(del).not.toHaveAttribute('data-disabled');
      const reason = within(del).getByText(REASON);
      expect(reason).toHaveClass('text-xs', 'text-muted-foreground');
    });

    it('ラベル側だけを淡色にし、理由の文は読める濃さのまま', async () => {
      const user = setupUser();
      renderBlocked();
      await openMenu(user);
      const del = screen.getByRole('menuitem', { name: /削除/ });
      expect(within(del).getByText('削除', { selector: 'span' })).toHaveClass('opacity-45');
      expect(within(del).getByText(REASON).className).not.toContain('opacity');
    });

    it('クリックしても onDelete は呼ばれず、メニューも閉じない', async () => {
      const user = setupUser();
      const onDelete = renderBlocked();
      await openMenu(user);
      await user.click(screen.getByRole('menuitem', { name: /削除/ }));
      expect(onDelete).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('キーボードで項目に止まれて、Enter を押しても onDelete は呼ばれない', async () => {
      const user = setupUser();
      const onDelete = renderBlocked();
      await openMenu(user);
      const del = screen.getByRole('menuitem', { name: /削除/ });
      del.focus();
      expect(del).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onDelete).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('他の項目は今までどおり選べる', async () => {
      const user = setupUser();
      const onSelect = vi.fn();
      renderMenu({
        menu: [{ label: '統合…', onSelect }],
        delete: { onDelete: vi.fn(), disabledReason: REASON }
      });
      await openMenu(user);
      await user.click(screen.getByRole('menuitem', { name: '統合…' }));
      expect(onSelect).toHaveBeenCalledOnce();
    });
  });

  // menu 項目にも削除と同じ「選べるが何も起きない」状態がある（自分自身の無効化など、押せない理由を見せたい操作）
  describe('操作できない menu 項目（disabledReason）', () => {
    const MENU_REASON = '自分自身は無効化できません';

    function renderBlockedItem(onSelect = vi.fn()) {
      renderMenu({
        menu: [
          { label: '視聴制限…', onSelect: vi.fn() },
          { label: '無効化', icon: Shuffle, onSelect, disabledReason: MENU_REASON }
        ]
      });
      return onSelect;
    }

    it('Radix の disabled ではなく aria-disabled にし、理由を項目の中の文で出す', async () => {
      const user = setupUser();
      renderBlockedItem();
      await openMenu(user);
      const item = screen.getByRole('menuitem', { name: new RegExp(`無効化.*${MENU_REASON}`) });
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).not.toHaveAttribute('data-disabled');
      const reason = within(item).getByText(MENU_REASON);
      expect(reason).toHaveClass('text-xs', 'text-muted-foreground');
    });

    it('ラベルとアイコンだけを淡色にし、理由の文は読める濃さのまま', async () => {
      const user = setupUser();
      renderBlockedItem();
      await openMenu(user);
      const item = screen.getByRole('menuitem', { name: /無効化/ });
      expect(within(item).getByText('無効化', { selector: 'span' })).toHaveClass('opacity-45');
      expect(item.querySelector('svg')).toHaveClass('opacity-45');
      expect(within(item).getByText(MENU_REASON).className).not.toContain('opacity');
    });

    it('削除ではないので destructive にはしない', async () => {
      const user = setupUser();
      renderBlockedItem();
      await openMenu(user);
      expect(screen.getByRole('menuitem', { name: /無効化/ })).toHaveAttribute(
        'data-variant',
        'default'
      );
    });

    it('クリックしても onSelect は呼ばれず、メニューも閉じない', async () => {
      const user = setupUser();
      const onSelect = renderBlockedItem();
      await openMenu(user);
      await user.click(screen.getByRole('menuitem', { name: /無効化/ }));
      expect(onSelect).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('キーボードで項目に止まれて、Enter を押しても onSelect は呼ばれない', async () => {
      const user = setupUser();
      const onSelect = renderBlockedItem();
      await openMenu(user);
      const item = screen.getByRole('menuitem', { name: /無効化/ });
      item.focus();
      expect(item).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(onSelect).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    });

    it('disabledReason の無い項目は今までどおり選べて、aria-disabled にならない', async () => {
      const user = setupUser();
      const open = vi.fn();
      renderMenu({
        menu: [
          { label: '視聴制限…', onSelect: open },
          { label: '無効化', onSelect: vi.fn(), disabledReason: MENU_REASON }
        ]
      });
      await openMenu(user);
      expect(screen.getByRole('menuitem', { name: '視聴制限…' })).not.toHaveAttribute(
        'aria-disabled'
      );
      await user.click(screen.getByRole('menuitem', { name: '視聴制限…' }));
      expect(open).toHaveBeenCalledOnce();
    });

    it('icon が無い項目でも理由が出る', async () => {
      const user = setupUser();
      renderMenu({
        menu: [{ label: '無効化', onSelect: vi.fn(), disabledReason: MENU_REASON }]
      });
      await openMenu(user);
      const item = screen.getByRole('menuitem', { name: /無効化/ });
      expect(item.querySelector('svg')).toBeNull();
      expect(within(item).getByText(MENU_REASON)).toBeInTheDocument();
    });
  });
});
