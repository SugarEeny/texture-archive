import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockIsAdmin = true;
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: mockIsAdmin }) }));
vi.mock('@/services/api', () => ({
  api: {
    downloadMasterCsv: vi.fn(),
    previewMasterCsvImport: vi.fn(),
    applyMasterCsvImport: vi.fn()
  }
}));
vi.mock('@/utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

import { MasterCsvButton } from './MasterCsvButton';

beforeEach(() => {
  mockIsAdmin = true;
  localStorage.clear();
});

describe('MasterCsvButton', () => {
  it('押すまでダイアログを組み立てない', () => {
    render(<MasterCsvButton kind='tags' />);
    expect(screen.getByRole('button', { name: 'CSV' })).toBeInTheDocument();
    expect(screen.queryByText('書き出す')).not.toBeInTheDocument();
  });

  it('押すとダイアログが開く', async () => {
    render(<MasterCsvButton kind='tags' />);
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(screen.getByText('書き出す')).toBeInTheDocument();
  });

  it('非 admin でも書き出しは使えるが読み込みは出さない', async () => {
    // /master/tags は URL 直打ちで role=user も到達できる。
    // 「押せるのに必ず 403」というボタンを見せない
    mockIsAdmin = false;
    render(<MasterCsvButton kind='tags' />);
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(screen.getByText('書き出す')).toBeInTheDocument();
    expect(screen.queryByText('読み込む')).not.toBeInTheDocument();
  });

  it('種目に応じた見出しを出す', async () => {
    render(<MasterCsvButton kind='tag-categories' />);
    await userEvent.click(screen.getByRole('button', { name: 'CSV' }));
    expect(screen.getByText('タグカテゴリーの CSV')).toBeInTheDocument();
  });
});
