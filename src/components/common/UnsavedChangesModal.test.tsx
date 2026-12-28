import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnsavedChangesModal } from './UnsavedChangesModal';

describe('UnsavedChangesModal', () => {
  describe('destinationKind=add-page', () => {
    it('追加ページ向けタイトルを表示する', () => {
      render(
        <UnsavedChangesModal
          open
          destinationKind='add-page'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      expect(screen.getByText('入力中の項目を引き継ぎますか？')).toBeInTheDocument();
    });

    it('キャンセル・保持せず移動・保持して移動 の3ボタンを表示する', () => {
      render(
        <UnsavedChangesModal
          open
          destinationKind='add-page'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '保持せず移動' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '保持して移動' })).toBeInTheDocument();
    });

    it('キャンセルクリックで onCancel を呼ぶ', async () => {
      const onCancel = vi.fn();
      render(
        <UnsavedChangesModal
          open
          destinationKind='add-page'
          onCancel={onCancel}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('保持せず移動クリックで onLeave を呼ぶ', async () => {
      const onLeave = vi.fn();
      render(
        <UnsavedChangesModal
          open
          destinationKind='add-page'
          onCancel={vi.fn()}
          onLeave={onLeave}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: '保持せず移動' }));
      expect(onLeave).toHaveBeenCalledOnce();
    });

    it('保持して移動クリックで onLeaveWithCarryover を呼ぶ', async () => {
      const onLeaveWithCarryover = vi.fn();
      render(
        <UnsavedChangesModal
          open
          destinationKind='add-page'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={onLeaveWithCarryover}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: '保持して移動' }));
      expect(onLeaveWithCarryover).toHaveBeenCalledOnce();
    });
  });

  describe('destinationKind=other', () => {
    it('離脱確認タイトルを表示する', () => {
      render(
        <UnsavedChangesModal
          open
          destinationKind='other'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      expect(screen.getByText('入力内容が破棄されます')).toBeInTheDocument();
    });

    it('離脱確認メッセージを表示する', () => {
      render(
        <UnsavedChangesModal
          open
          destinationKind='other'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      expect(screen.getByText('このページを離れると入力中の内容が失われます')).toBeInTheDocument();
    });

    it('キャンセルと移動の2ボタンを表示する', () => {
      render(
        <UnsavedChangesModal
          open
          destinationKind='other'
          onCancel={vi.fn()}
          onLeave={vi.fn()}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: 'キャンセル' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '移動' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '保持して移動' })).not.toBeInTheDocument();
    });

    it('移動クリックで onLeave を呼ぶ', async () => {
      const onLeave = vi.fn();
      render(
        <UnsavedChangesModal
          open
          destinationKind='other'
          onCancel={vi.fn()}
          onLeave={onLeave}
          onLeaveWithCarryover={vi.fn()}
        />
      );
      await userEvent.click(screen.getByRole('button', { name: '移動' }));
      expect(onLeave).toHaveBeenCalledOnce();
    });
  });

  it('open=false のときモーダルが表示されない', () => {
    render(
      <UnsavedChangesModal
        open={false}
        destinationKind='other'
        onCancel={vi.fn()}
        onLeave={vi.fn()}
        onLeaveWithCarryover={vi.fn()}
      />
    );
    expect(screen.queryByText('入力内容が破棄されます')).not.toBeInTheDocument();
  });

  // useBlocker が出すダイアログ。積むと blocker.proceed() の go(delta) がガードの段に吸われて離れられなくなる
  it('開いても履歴を積まない', () => {
    const lengthBefore = history.length;
    render(
      <UnsavedChangesModal
        open
        destinationKind='other'
        onCancel={vi.fn()}
        onLeave={vi.fn()}
        onLeaveWithCarryover={vi.fn()}
      />
    );
    expect(history.length).toBe(lengthBefore);
  });
});
