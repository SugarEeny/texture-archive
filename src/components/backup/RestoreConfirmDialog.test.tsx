import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RestoreConfirmDialog } from './RestoreConfirmDialog';
import type { RestoreStep } from '@/hooks/useBackupRestore';

const source = { kind: 'server' as const, name: 'ta-backup-20260906-120000.db' };
const summary = {
  users: 2,
  adminUsers: 1,
  contents: 77,
  sizeBytes: 1_048_576,
  journalMode: 'delete'
};

function renderStep(
  step: RestoreStep,
  handlers: Partial<Record<'onConfirm' | 'onCancel' | 'onReload', () => void>> = {}
) {
  const props = { onConfirm: vi.fn(), onCancel: vi.fn(), onReload: vi.fn(), ...handlers };
  render(<RestoreConfirmDialog step={step} {...props} />);
  return props;
}

describe('RestoreConfirmDialog', () => {
  it('idle では何も出さない', () => {
    renderStep({ status: 'idle' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('検査中は復元元の名前と検査中の表示だけ', () => {
    renderStep({ status: 'inspecting', source });
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent(source.name);
    expect(dialog).toHaveTextContent('控えを検査しています');
    expect(screen.queryByRole('button', { name: '復元する' })).not.toBeInTheDocument();
  });

  it('検査に通ると件数と 3 つの警告を出し、「復元する」で onConfirm', async () => {
    const { onConfirm } = renderStep({
      status: 'confirm',
      source,
      validation: { ok: true, summary }
    });
    const dialog = screen.getByRole('alertdialog');

    expect(dialog).toHaveTextContent('作品 77 件');
    expect(dialog).toHaveTextContent('ユーザー 2 人（うち管理者 1）');
    expect(dialog).toHaveTextContent('1.0 MB');
    expect(dialog).toHaveTextContent('現在のデータベースは失われます');
    expect(dialog).toHaveTextContent('作品のファイルは戻りません');
    expect(dialog).toHaveTextContent('他の人のログインは全て切れます');

    await userEvent.click(screen.getByRole('button', { name: '復元する' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('検査で落ちたら理由と details を出し、「復元する」は出さない', () => {
    renderStep({
      status: 'confirm',
      source,
      validation: {
        ok: false,
        reason: 'スキーマが現在のサーバーと違います',
        details: ['テーブル foo がありません']
      }
    });
    const dialog = screen.getByRole('alertdialog');

    expect(dialog).toHaveTextContent('スキーマが現在のサーバーと違います');
    expect(dialog).toHaveTextContent('テーブル foo がありません');
    expect(screen.queryByRole('button', { name: '復元する' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '閉じる' })).toBeEnabled();
  });

  it('実行中はキャンセルできない', () => {
    renderStep({ status: 'restoring', source });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('差し替えています');
    expect(screen.getByRole('button', { name: '閉じる' })).toBeDisabled();
  });

  it('完了（セッション維持）は直前の控えを出し、「再読み込み」で onReload', async () => {
    const { onReload } = renderStep({
      status: 'done',
      source,
      result: { safetyBackup: 'ta-backup-20260906-130000.db', sessionKept: true, summary }
    });
    const dialog = screen.getByRole('alertdialog');

    expect(dialog).toHaveTextContent('復元しました');
    expect(dialog).toHaveTextContent('直前の控え: ta-backup-20260906-130000.db');
    expect(dialog).not.toHaveTextContent('ログインし直して');

    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(onReload).toHaveBeenCalled();
  });

  it('完了（セッション切れ）はログインし直す旨を出す', () => {
    renderStep({
      status: 'done',
      source,
      result: { safetyBackup: 'ta-backup-20260906-130000.db', sessionKept: false, summary }
    });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('ログインし直してください');
  });

  it('失敗はメッセージを出し、閉じられる', async () => {
    const { onCancel } = renderStep({ status: 'error', source, message: '進行中の処理があります' });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('進行中の処理があります');

    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onCancel).toHaveBeenCalled();
  });
});
