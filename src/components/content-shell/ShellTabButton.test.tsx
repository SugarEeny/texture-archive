import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ShellTabButton } from './ShellTabButton';
import { makeShellTab } from './shellTabFixtures';

function setup(tabOver = {}, selected = false) {
  const handlers = {
    onSelect: vi.fn(),
    onRemove: vi.fn(),
    onLabelChange: vi.fn(),
    onLabelReset: vi.fn()
  };
  const tab = makeShellTab(tabOver);
  render(<ShellTabButton tab={tab} selected={selected} {...handlers} />);
  return { handlers, tab };
}

/** 「⋯」メニューを開いて項目を押す */
async function pickMenuItem(name: string) {
  await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
  await userEvent.click(await screen.findByRole('menuitem', { name }));
}

describe('ShellTabButton', () => {
  it('押すと key を渡して onSelect が呼ばれ、aria-selected が付く', async () => {
    const { handlers } = setup({ key: 'slot:v1', label: 'variant1' }, true);
    const tab = screen.getByRole('tab', { name: 'variant1' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(tab);
    expect(handlers.onSelect).toHaveBeenCalledWith('slot:v1');
  });

  it('「このタブを削除」は removable のときだけ「⋯」に出て、key を渡す', async () => {
    const { handlers } = setup({ key: 'slot:v1', label: 'v', removable: true }, true);
    await pickMenuItem('このタブを削除');
    expect(handlers.onRemove).toHaveBeenCalledWith('slot:v1');
  });

  it('本体(removable=false)のメニューには「このタブを削除」が無い', async () => {
    setup({}, true);
    await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
    expect(await screen.findByRole('menuitem', { name: 'ラベルを編集' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'このタブを削除' })).toBeNull();
  });

  it('「⋯」は選択中のタブにだけ出る（× も鉛筆も直置きしない）', () => {
    const { unmount } = render(
      <ShellTabButton
        tab={makeShellTab()}
        selected={false}
        onSelect={vi.fn()}
        onRemove={vi.fn()}
        onLabelChange={vi.fn()}
        onLabelReset={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: 'タブのメニュー' })).toBeNull();
    unmount();
    setup({ removable: true }, true);
    expect(screen.getByRole('button', { name: 'タブのメニュー' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ラベルを編集' })).toBeNull();
    expect(screen.queryByRole('button', { name: /を削除/ })).toBeNull();
  });

  it('tab ボタンの中に button を入れ子にしない', () => {
    setup({ removable: true }, true);
    const tab = screen.getByRole('tab');
    expect(tab.querySelector('button')).toBeNull();
  });

  it('Enter で確定する', async () => {
    const { handlers } = setup({ key: 'slot:main' }, true);
    await pickMenuItem('ラベルを編集');
    const input = screen.getByRole('textbox');
    await userEvent.clear(input);
    await userEvent.type(input, '特典{Enter}');
    expect(handlers.onLabelChange).toHaveBeenCalledTimes(1);
    expect(handlers.onLabelChange).toHaveBeenCalledWith('slot:main', '特典');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('Esc で取り消し、確定しない', async () => {
    const { handlers } = setup({}, true);
    await pickMenuItem('ラベルを編集');
    await userEvent.type(screen.getByRole('textbox'), 'abc{Escape}');
    expect(handlers.onLabelChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('変換中の Enter では確定しない', async () => {
    const { handlers } = setup({}, true);
    await pickMenuItem('ラベルを編集');
    const input = screen.getByRole('textbox');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true, keyCode: 229 });
    expect(handlers.onLabelChange).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('空に戻して確定すると空文字を渡す(表示は placeholder の名前になる)', async () => {
    const { handlers } = setup({ key: 'slot:v1', label: '特典', placeholder: 'variant1' }, true);
    await pickMenuItem('ラベルを編集');
    const input = screen.getByRole('textbox');
    expect(input).toHaveValue('特典');
    expect(input).toHaveAttribute('placeholder', 'variant1');
    await userEvent.clear(input);
    await userEvent.keyboard('{Enter}');
    expect(handlers.onLabelChange).toHaveBeenCalledWith('slot:v1', '');
  });

  it('名前未設定(label が placeholder と同じ)なら入力欄は空で始まる', async () => {
    setup({ label: 'main', placeholder: 'main' }, true);
    await pickMenuItem('ラベルを編集');
    expect(screen.getByRole('textbox')).toHaveValue('');
  });

  it('modified のときだけリセットが出て、ラベルは警告色', async () => {
    const { handlers } = setup({ key: 'slot:v1', label: 'x', modified: true }, false);
    expect(screen.getByText('x')).toHaveClass('text-warning');
    await userEvent.click(screen.getByRole('button', { name: 'ラベルをリセット' }));
    expect(handlers.onLabelReset).toHaveBeenCalledWith('slot:v1');
  });

  it('modified でなければリセットは出ない', () => {
    setup({}, true);
    expect(screen.queryByRole('button', { name: 'ラベルをリセット' })).toBeNull();
  });

  it('unsaved の点は非選択のときだけ出る', () => {
    const { unmount } = render(
      <ShellTabButton
        tab={makeShellTab({ unsaved: true })}
        selected={false}
        onSelect={vi.fn()}
        onRemove={vi.fn()}
        onLabelChange={vi.fn()}
        onLabelReset={vi.fn()}
      />
    );
    expect(screen.getByLabelText('未保存の変更')).toBeInTheDocument();
    unmount();
    setup({ unsaved: true }, true);
    expect(screen.queryByLabelText('未保存の変更')).toBeNull();
  });

  it('記事のタブにだけアイコンが付く', () => {
    const { unmount } = render(
      <ShellTabButton
        tab={makeShellTab({ type: 'article', label: '記事' })}
        selected={false}
        onSelect={vi.fn()}
        onRemove={vi.fn()}
        onLabelChange={vi.fn()}
        onLabelReset={vi.fn()}
      />
    );
    expect(screen.getByRole('tab').querySelector('svg')).not.toBeNull();
    unmount();
    setup({ type: 'variant', label: 'v' });
    expect(screen.getByRole('tab').querySelector('svg')).toBeNull();
  });

  it('labelEditable=false(本文の読み込み前)ならメニューに「ラベルを編集」を出さない', async () => {
    setup({ labelEditable: false, removable: true }, true);
    await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
    expect(await screen.findByRole('menuitem', { name: 'このタブを削除' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'ラベルを編集' })).toBeNull();
  });

  it('編集できる項目が 1 つも無ければ「⋯」を出さない', () => {
    setup({ labelEditable: false, removable: false }, true);
    expect(screen.queryByRole('button', { name: 'タブのメニュー' })).toBeNull();
  });

  it('ラベルを編集で入力を開いた後、フォーカスを「⋯」へ戻さず確定もされない', async () => {
    const { handlers } = setup({ key: 'slot:main' }, true);
    await pickMenuItem('ラベルを編集');
    const input = screen.getByRole('textbox');
    expect(input).toHaveFocus();
    expect(handlers.onLabelChange).not.toHaveBeenCalled();
  });

  describe('本体にする', () => {
    it('promoteContentId があり onPromote を渡したときだけメニューに出て、key を渡す', async () => {
      const onPromote = vi.fn();
      render(
        <ShellTabButton
          tab={makeShellTab({
            key: 'slot:v1',
            type: 'variant',
            removable: true,
            promoteContentId: 7
          })}
          selected
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onPromote={onPromote}
        />
      );
      await pickMenuItem('本体にする');
      expect(onPromote).toHaveBeenCalledWith('slot:v1');
    });

    it('onPromote が無い（追加ページ）/ promoteContentId が null なら出ない', async () => {
      const { unmount } = render(
        <ShellTabButton
          tab={makeShellTab({ type: 'variant', removable: true, promoteContentId: 7 })}
          selected
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      expect(await screen.findByRole('menuitem', { name: 'ラベルを編集' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: '本体にする' })).toBeNull();
      unmount();
      render(
        <ShellTabButton
          tab={makeShellTab({ type: 'variant', removable: true, promoteContentId: null })}
          selected
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onPromote={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      expect(await screen.findByRole('menuitem', { name: 'ラベルを編集' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: '本体にする' })).toBeNull();
    });

    it('promoteDisabledReason があれば項目は無効で理由を出し、選んでも onPromote を呼ばない', async () => {
      const onPromote = vi.fn();
      render(
        <ShellTabButton
          tab={makeShellTab({ type: 'variant', removable: true, promoteContentId: 7 })}
          selected
          promoteDisabledReason='保存してから入れ替えてください'
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onPromote={onPromote}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: 'タブのメニュー' }));
      const item = await screen.findByRole('menuitem', { name: /本体にする/ });
      expect(item).toHaveAttribute('aria-disabled', 'true');
      expect(item).toHaveTextContent('保存してから入れ替えてください');
      await userEvent.click(item);
      expect(onPromote).not.toHaveBeenCalled();
    });

    it('選んだ後にメニューが閉じ、body の pointer-events は none のまま残らない', async () => {
      render(
        <ShellTabButton
          tab={makeShellTab({ type: 'variant', removable: true, promoteContentId: 7 })}
          selected
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onPromote={vi.fn()}
        />
      );
      await pickMenuItem('本体にする');
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(document.body.style.pointerEvents).not.toBe('none');
    });
  });

  describe('削除予定(pendingRemoval)', () => {
    const pendingTab = {
      key: 'slot:v1',
      label: 'v',
      type: 'variant' as const,
      removable: true,
      pendingRemoval: true
    };

    it('取り消し線 + 控えめな文字色で、「削除を取り消す」の小ボタンを出す（メニューは出さない）', async () => {
      const onRestore = vi.fn();
      render(
        <ShellTabButton
          tab={makeShellTab(pendingTab)}
          selected={false}
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onRestore={onRestore}
        />
      );
      expect(screen.getByText('v')).toHaveClass('line-through', 'text-muted-foreground');
      expect(screen.queryByRole('button', { name: 'タブのメニュー' })).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: '削除を取り消す' }));
      expect(onRestore).toHaveBeenCalledWith('slot:v1');
    });

    it('差分のタブは選べず、記事のタブは選べる。選択中でもメニューは出さない', async () => {
      const { unmount } = render(
        <ShellTabButton
          tab={makeShellTab(pendingTab)}
          selected
          onSelect={vi.fn()}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onRestore={vi.fn()}
        />
      );
      expect(screen.getByRole('tab')).toBeDisabled();
      expect(screen.queryByRole('button', { name: 'タブのメニュー' })).toBeNull();
      unmount();
      const onSelect = vi.fn();
      render(
        <ShellTabButton
          tab={makeShellTab({ ...pendingTab, type: 'article', key: 'article:a' })}
          selected={false}
          onSelect={onSelect}
          onRemove={vi.fn()}
          onLabelChange={vi.fn()}
          onLabelReset={vi.fn()}
          onRestore={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('tab'));
      expect(onSelect).toHaveBeenCalledWith('article:a');
    });

    it('予定でなければ「削除を取り消す」は出ない', () => {
      setup({ removable: true });
      expect(screen.queryByRole('button', { name: '削除を取り消す' })).toBeNull();
    });
  });
});
