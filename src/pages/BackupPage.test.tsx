import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BackupPage from './BackupPage';
import { EXPORT_ITEMS } from '../components/export/exportItems';
import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';

// ネットワークとブラウザのダウンロード API という2つの境界だけモックする
vi.mock('../utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

const BACKUP = {
  name: 'ta-backup-20260906-120000.db',
  bytes: 1_048_576,
  createdAt: '2026-09-06T03:00:00.000Z'
};

describe('BackupPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(triggerBlobDownload).mockClear();
    vi.spyOn(api, 'listBackups').mockResolvedValue([]);
  });

  it('3 つの段を出す', async () => {
    render(<BackupPage />);

    expect(screen.getByRole('heading', { name: 'いま落とす' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'サーバーにある控え' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '手元のファイルから復元' })).toBeInTheDocument();
    expect(await screen.findByText(/控えはありません/)).toBeInTheDocument();
  });

  it('レジストリの全種目を1行ずつ出す', async () => {
    render(<BackupPage />);

    for (const item of EXPORT_ITEMS) {
      expect(screen.getByText(item.label)).toBeInTheDocument();
    }
    await screen.findByText(/控えはありません/);
    expect(screen.getAllByRole('button', { name: /ダウンロード/ })).toHaveLength(
      EXPORT_ITEMS.length
    );
  });

  it('押した行の id でエクスポートを取得してダウンロードを起こす', async () => {
    const blob = new Blob(['db']);
    vi.spyOn(api, 'downloadExport').mockResolvedValue({ blob, filename: 'ta-backup-1.db' });

    render(<BackupPage />);
    await userEvent.click(screen.getAllByRole('button', { name: /ダウンロード/ })[0]);

    await waitFor(() => expect(api.downloadExport).toHaveBeenCalledWith(EXPORT_ITEMS[0].id));
    expect(triggerBlobDownload).toHaveBeenCalledWith(blob, 'ta-backup-1.db');
  });

  it('失敗するとサーバーのメッセージをページ内に出す', async () => {
    vi.spyOn(api, 'downloadExport').mockRejectedValue(
      new Error('この操作には管理者権限が必要です')
    );

    render(<BackupPage />);
    await userEvent.click(screen.getAllByRole('button', { name: /ダウンロード/ })[0]);

    expect(await screen.findByText('この操作には管理者権限が必要です')).toBeInTheDocument();
  });

  it('取得中は全種目のボタンを押せなくする', async () => {
    vi.spyOn(api, 'downloadExport').mockReturnValue(new Promise(() => {}));

    render(<BackupPage />);
    await screen.findByText(/控えはありません/);
    await userEvent.click(screen.getAllByRole('button', { name: /ダウンロード/ })[0]);

    await waitFor(() => {
      for (const button of screen.getAllByRole('button')) {
        expect(button).toBeDisabled();
      }
    });
  });

  it('控えの一覧を出し、「復元」で検査してから確認ダイアログを開く', async () => {
    vi.spyOn(api, 'listBackups').mockResolvedValue([BACKUP]);
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({
      ok: true,
      summary: {
        users: 2,
        adminUsers: 1,
        contents: 77,
        sizeBytes: 1_048_576,
        journalMode: 'delete'
      }
    });

    render(<BackupPage />);
    // 一覧は非同期に届く。「検査して復元」（手元のファイル用）と取り違えないよう行を待ってから exact で引く
    await screen.findByText(BACKUP.name);
    await userEvent.click(screen.getByRole('button', { name: '復元' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(api.inspectBackup).toHaveBeenCalledWith(BACKUP.name);
    expect(dialog).toHaveTextContent(BACKUP.name);
    expect(dialog).toHaveTextContent('作品 77 件');
  });

  it('控えの「ダウンロード」はその名前で取得する', async () => {
    vi.spyOn(api, 'listBackups').mockResolvedValue([BACKUP]);
    const blob = new Blob(['db']);
    vi.spyOn(api, 'downloadBackup').mockResolvedValue({ blob, filename: BACKUP.name });

    render(<BackupPage />);
    await screen.findByText(BACKUP.name);
    const buttons = screen.getAllByRole('button', { name: /ダウンロード/ });
    await userEvent.click(buttons[buttons.length - 1]);

    await waitFor(() => expect(api.downloadBackup).toHaveBeenCalledWith(BACKUP.name));
    expect(triggerBlobDownload).toHaveBeenCalledWith(blob, BACKUP.name);
  });

  it('復元が終わると一覧を取り直す（直前の控えが増えている）', async () => {
    const list = vi.spyOn(api, 'listBackups').mockResolvedValue([BACKUP]);
    vi.spyOn(api, 'inspectBackup').mockResolvedValue({
      ok: true,
      summary: { users: 1, adminUsers: 1, contents: 0, sizeBytes: 10, journalMode: 'delete' }
    });
    vi.spyOn(api, 'restoreBackup').mockResolvedValue({
      safetyBackup: 'ta-backup-20260906-130000.db',
      sessionKept: true,
      summary: { users: 1, adminUsers: 1, contents: 0, sizeBytes: 10, journalMode: 'delete' }
    });
    const onReload = vi.fn();

    render(<BackupPage onReload={onReload} />);
    await screen.findByText(BACKUP.name);
    await userEvent.click(screen.getByRole('button', { name: '復元' }));
    await userEvent.click(await screen.findByRole('button', { name: '復元する' }));

    expect(await screen.findByText('復元しました')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: '再読み込み' }));
    expect(onReload).toHaveBeenCalled();
  });
});
