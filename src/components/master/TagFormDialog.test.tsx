import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagFormDialog } from './TagFormDialog';
import type { TagCategoryWithCount, TagDetail } from '@/services/api';

const makeCategories = (): TagCategoryWithCount[] => [
  { id: 1, name: 'キャラクター', autoSplit: false, tagCount: 5 },
  { id: 2, name: 'ジャンル', autoSplit: false, tagCount: 3 }
];

const makeTags = (): TagDetail[] => [
  {
    id: 10,
    name: '美少女',
    categoryId: 1,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 8,
    aliases: []
  },
  {
    id: 11,
    name: 'バトル',
    categoryId: 2,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 3,
    aliases: []
  }
];

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  title: 'タグを追加',
  categories: makeCategories(),
  allTags: makeTags(),
  onSubmit: vi.fn().mockResolvedValue(undefined)
};

describe('TagFormDialog', () => {
  it('open=false のときコンテンツが表示されない', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} open={false} />);
    });
    expect(screen.queryByText('タグを追加')).not.toBeInTheDocument();
  });

  it('編集ではタグの ID を出し、追加では出さない', async () => {
    const { rerender } = render(<TagFormDialog {...defaultProps} />);
    expect(screen.queryByRole('button', { name: /^ID / })).not.toBeInTheDocument();
    await act(async () => {
      rerender(
        <TagFormDialog
          {...defaultProps}
          key='edit'
          title='タグを編集'
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: 1,
            primaryParentId: null,
            parentIds: [],
            aliases: [],
            adult: false
          }}
        />
      );
    });
    const idButton = screen.getByRole('button', { name: 'ID 10 をコピー' });
    expect(idButton).toBeInTheDocument();
    expect(idButton).not.toHaveFocus();
  });

  it('タイトルが空のとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} />);
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('タイトルを入力すると保存ボタンが有効になる', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('保存ボタンクリックで onSubmit が name とともに呼ばれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: '魔法少女' }));
  });

  it('initialValues がある場合タイトルが初期値に設定される', async () => {
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: 1,
            primaryParentId: null,
            parentIds: []
          }}
        />
      );
    });
    expect(screen.getByDisplayValue('美少女')).toBeInTheDocument();
  });

  it('edit mode で変更なしのとき保存ボタンが disabled', async () => {
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: null,
            primaryParentId: null,
            parentIds: []
          }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
  });

  it('親タグは「候補」と「選択済み」を切り替えるボタンを持ち、選んだ数を出す', async () => {
    render(<TagFormDialog {...defaultProps} />);
    expect(screen.getByRole('button', { name: '候補' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '+ 美少女' }));
    expect(screen.getByRole('button', { name: '選択済み1' })).toBeInTheDocument();
  });

  it('TagCandidatePanel（親タグ候補）が表示される', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} />);
    });
    // 候補パネルのカテゴリタブが表示される（「全て」タブ）
    expect(screen.getByRole('button', { name: '全て' })).toBeInTheDocument();
  });

  it('親タグをクリックすると親タグリストに追加され onSubmit に parentIds が含まれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    // 候補リストの「美少女」をクリック
    await userEvent.click(screen.getByRole('button', { name: '+ 美少女' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ parentIds: [10] }));
  });

  it('別名を確定して保存すると onSubmit に aliases が含まれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    await userEvent.type(screen.getByLabelText('別名を追加'), 'まほしょ{Enter}');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['まほしょ'] }));
  });

  // Enter を押し忘れたまま保存されても入力が消えてはいけない
  it('Enter を押していない別名も onSubmit に含まれる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    await userEvent.type(screen.getByLabelText('別名を追加'), 'まほしょ');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['まほしょ'] }));
  });

  // サーバーは aliases 省略時に既存の別名へ触らないので、触っていない時に付けてはいけない
  it('別名を触っていなければ onSubmit に aliases が付かない', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '魔法少女');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('aliases');
  });

  it('initialValues の別名がチップで初期表示される', async () => {
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: null,
            primaryParentId: null,
            parentIds: [],
            aliases: ['びしょうじょ']
          }}
        />
      );
    });
    expect(screen.getByText('びしょうじょ')).toBeInTheDocument();
  });

  it('edit mode で別名だけ足しても保存ボタンが有効になる', async () => {
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: null,
            primaryParentId: null,
            parentIds: []
          }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('別名を追加'), 'びしょうじょ{Enter}');
    expect(screen.getByRole('button', { name: '保存する' })).toBeEnabled();
  });

  it('edit mode で別名を削除して保存すると残りの別名だけが送られる', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          onSubmit={onSubmit}
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: null,
            primaryParentId: null,
            parentIds: [],
            aliases: ['びしょうじょ', 'びしょ']
          }}
        />
      );
    });
    await userEvent.click(screen.getByRole('button', { name: 'びしょ を削除' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ aliases: ['びしょうじょ'] }));
  });
});

// タグの編集ダイアログの中の操作（統合・分割 / 削除）。表示は EntityFormDialog と同じ
// フッター部品（MasterDialogFooter）が担う
describe('TagFormDialog (actions)', () => {
  const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

  it('保存とキャンセルは、スクロールする本文の外に置く', () => {
    render(<TagFormDialog {...defaultProps} />);
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toContainElement(screen.getByPlaceholderText('タグ名'));
    for (const name of ['保存する', 'キャンセル'])
      expect(body).not.toContainElement(screen.getByRole('button', { name }));
  });

  it('actions を渡さなければ従来どおり（削除も「⋯」も出ない）', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} />);
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'その他の操作' })).not.toBeInTheDocument();
    const row = screen.getByRole('button', { name: 'キャンセル' }).parentElement?.parentElement;
    expect(row).toHaveClass('justify-end');
  });

  it('delete だけなら削除ボタンが直置きされ、押すと onDelete が呼ばれる', async () => {
    const user = setupUser();
    const onDelete = vi.fn();
    await act(async () => {
      render(<TagFormDialog {...defaultProps} actions={{ delete: { onDelete } }} />);
    });
    // 保存が止まっている（未入力）間も押せる
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(onDelete).toHaveBeenCalledOnce();
  });

  it('menu があれば「⋯」になり、削除は直置きされずメニューの中に入る', async () => {
    const user = setupUser();
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          onOpenChange={onOpenChange}
          actions={{
            menu: [{ label: '統合・分割…', onSelect }],
            delete: { onDelete: vi.fn() }
          }}
        />
      );
    });
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '統合・分割…' }));
    expect(onSelect).toHaveBeenCalledOnce();
    // メニュー内の操作を外側クリックと取り違えて、ダイアログごと閉じないこと
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('actions.error はフッターの上に role=alert で出る', async () => {
    await act(async () => {
      render(<TagFormDialog {...defaultProps} actions={{ error: '削除に失敗しました' }} />);
    });
    expect(screen.getByRole('alert')).toHaveTextContent('削除に失敗しました');
  });

  it('成人向けだけ変えても保存でき、onSubmit に adult が載る', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(
        <TagFormDialog
          {...defaultProps}
          title='タグを編集'
          onSubmit={onSubmit}
          initialValues={{
            id: 10,
            name: '美少女',
            categoryId: null,
            primaryParentId: null,
            parentIds: [],
            adult: false
          }}
        />
      );
    });
    expect(screen.getByRole('button', { name: '保存する' })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'あり' }));
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ adult: true, fieldsChanged: true })
    );
  });

  it('新規作成の adult は既定で false', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      render(<TagFormDialog {...defaultProps} onSubmit={onSubmit} />);
    });
    await userEvent.type(screen.getByPlaceholderText('タグ名'), '新タグ');
    await userEvent.click(screen.getByRole('button', { name: '保存する' }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ adult: false }));
  });
});
