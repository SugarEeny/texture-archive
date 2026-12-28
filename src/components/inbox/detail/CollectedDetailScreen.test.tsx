import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedDetailScreen } from './CollectedDetailScreen';

describe('CollectedDetailScreen', () => {
  it('children を描く', () => {
    render(
      <CollectedDetailScreen onBack={vi.fn()} onDelete={vi.fn()}>
        <p>本文</p>
      </CollectedDetailScreen>
    );
    expect(screen.getByText('本文')).toBeInTheDocument();
  });

  it('「一覧」を押すと onBack を呼ぶ', async () => {
    const onBack = vi.fn();
    const user = userEvent.setup();
    render(
      <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
        <p>本文</p>
      </CollectedDetailScreen>
    );
    await user.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    expect(onBack).toHaveBeenCalled();
  });

  it('削除を押すと onDelete を呼ぶ', async () => {
    const onDelete = vi.fn();
    const user = userEvent.setup();
    render(
      <CollectedDetailScreen onBack={vi.fn()} onDelete={onDelete}>
        <p>本文</p>
      </CollectedDetailScreen>
    );
    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    expect(onDelete).toHaveBeenCalled();
  });

  it('onDelete=null では削除ボタンを出さない', () => {
    render(
      <CollectedDetailScreen onBack={vi.fn()} onDelete={null}>
        <p>本文</p>
      </CollectedDetailScreen>
    );
    expect(screen.queryByRole('button', { name: 'この採録を削除' })).not.toBeInTheDocument();
  });

  // Esc は「‹ 一覧」と同じ。詳細の上に出たダイアログ（削除の確認など）の Esc はダイアログだけを閉じ、
  // 詳細まで一緒に閉じないよう、フォーカスが詳細の外にあるときは反応しない
  describe('Esc', () => {
    it('Esc で onBack を呼ぶ（フォーカスがどこにも無いとき）', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      render(
        <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
          <p>本文</p>
        </CollectedDetailScreen>
      );
      await user.keyboard('{Escape}');
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('詳細の中にフォーカスがあっても Esc で onBack を呼ぶ', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      render(
        <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
          <button type='button'>中のボタン</button>
        </CollectedDetailScreen>
      );
      screen.getByRole('button', { name: '中のボタン' }).focus();
      await user.keyboard('{Escape}');
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('他のキーでは呼ばない', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      render(
        <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
          <p>本文</p>
        </CollectedDetailScreen>
      );
      await user.keyboard('{Enter}a{Backspace}');
      expect(onBack).not.toHaveBeenCalled();
    });

    it('詳細の外（ダイアログの中など）にフォーカスがあるときは呼ばない', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      render(
        <>
          <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
            <p>本文</p>
          </CollectedDetailScreen>
          <div role='alertdialog'>
            <button type='button'>キャンセル</button>
          </div>
        </>
      );
      screen.getByRole('button', { name: 'キャンセル' }).focus();
      await user.keyboard('{Escape}');
      expect(onBack).not.toHaveBeenCalled();
    });

    // 実機で起きた順序: ダイアログは自分の Esc 処理（document の capture）で先に閉じ、フォーカスを
    // 詳細の中（開いた元の削除ボタン）へ戻す。その後で詳細の Esc が走るので、「今のフォーカス」では
    // なく「キーを押した時点の対象」で詳細の外かを判定しないと、ダイアログと詳細が一緒に閉じる
    it('ダイアログが先に閉じてフォーカスを詳細へ戻しても、押した時点で外なら呼ばない', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      render(
        <>
          <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
            <button type='button'>削除の元</button>
          </CollectedDetailScreen>
          <div role='alertdialog'>
            <button type='button'>キャンセル</button>
          </div>
        </>
      );
      const returnFocus = (e: KeyboardEvent) => {
        if (e.key === 'Escape') screen.getByRole('button', { name: '削除の元' }).focus();
      };
      document.addEventListener('keydown', returnFocus, true);
      try {
        screen.getByRole('button', { name: 'キャンセル' }).focus();
        await user.keyboard('{Escape}');
      } finally {
        document.removeEventListener('keydown', returnFocus, true);
      }
      expect(onBack).not.toHaveBeenCalled();
    });

    it('外したあとは反応しない', async () => {
      const onBack = vi.fn();
      const user = userEvent.setup();
      const { unmount } = render(
        <CollectedDetailScreen onBack={onBack} onDelete={vi.fn()}>
          <p>本文</p>
        </CollectedDetailScreen>
      );
      unmount();
      await user.keyboard('{Escape}');
      expect(onBack).not.toHaveBeenCalled();
    });
  });
});
