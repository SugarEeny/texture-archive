import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackupListSection } from './BackupListSection';

const rows = [
  { name: 'ta-backup-20260906-120000.db', bytes: 1_048_576, createdAt: '2026-09-06T03:00:00.000Z' },
  { name: 'ta-backup-20260901-090000.db', bytes: 512, createdAt: '2026-09-01T00:00:00.000Z' }
];

function renderList(over: Partial<Parameters<typeof BackupListSection>[0]> = {}) {
  const props = {
    backups: rows,
    isLoading: false,
    downloadingName: null,
    onDownload: vi.fn(),
    onRestore: vi.fn(),
    ...over
  };
  render(<BackupListSection {...props} />);
  return props;
}

describe('BackupListSection', () => {
  it('読み込み中はその旨だけ', () => {
    renderList({ isLoading: true, backups: [] });
    expect(screen.getByText('読み込んでいます')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('空なら自動で作られる旨を出す', () => {
    renderList({ backups: [] });
    expect(screen.getByText(/控えはありません/)).toBeInTheDocument();
  });

  it('行ごとに名前・サイズを出し、ダウンロードと復元はその名前で呼ぶ', async () => {
    const { onDownload, onRestore } = renderList();

    expect(screen.getByText(rows[0].name)).toBeInTheDocument();
    expect(screen.getByText(/1\.0 MB/)).toBeInTheDocument();
    expect(screen.getByText(/512 B/)).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: /ダウンロード/ })[1]);
    expect(onDownload).toHaveBeenCalledWith(rows[1].name);
    await userEvent.click(screen.getAllByRole('button', { name: /復元/ })[0]);
    expect(onRestore).toHaveBeenCalledWith(rows[0].name);
  });

  it('取得中は全行のダウンロードを押せなくし、復元は押せる', () => {
    renderList({ downloadingName: rows[0].name });
    for (const b of screen.getAllByRole('button', { name: /ダウンロード/ })) {
      expect(b).toBeDisabled();
    }
    for (const b of screen.getAllByRole('button', { name: /復元/ })) {
      expect(b).toBeEnabled();
    }
  });
});
