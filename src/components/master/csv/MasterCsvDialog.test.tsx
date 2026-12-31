import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/services/api', () => ({
  api: {
    downloadMasterCsv: vi.fn(),
    previewMasterCsvImport: vi.fn(),
    applyMasterCsvImport: vi.fn()
  }
}));
vi.mock('@/utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

import { api } from '@/services/api';
import { MasterCsvDialog } from './MasterCsvDialog';
import type { MasterCsvSelection } from './MasterCsvExportSection';
import type { MasterCsvPlanDto } from '@/types/masterCsv';

const mockPreview = vi.mocked(api.previewMasterCsvImport);
const mockApply = vi.mocked(api.applyMasterCsvImport);
const mockDownload = vi.mocked(api.downloadMasterCsv);

function planOf(over: Partial<MasterCsvPlanDto> = {}): MasterCsvPlanDto {
  return {
    summary: { created: 0, updated: 1, unchanged: 0, untouched: 3 },
    diffs: [
      { line: 2, id: 1, label: 'SF', fields: [{ column: 'title', before: 'A', after: 'B' }] }
    ],
    diffTruncated: 0,
    changedColumnCounts: { title: 1 },
    errors: [],
    warnings: [],
    skipped: [],
    ignoredColumns: [],
    baseline: 'base-1',
    backupFile: null,
    ...over
  };
}

function renderDialog(canImport = true, selection?: MasterCsvSelection) {
  return render(
    <MasterCsvDialog
      open
      onOpenChange={vi.fn()}
      kind='tags'
      canImport={canImport}
      selection={selection}
    />
  );
}

const csvFile = () => new File(['id,title'], 'tags.csv', { type: 'text/csv' });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('MasterCsvDialog', () => {
  it('書き出しと読み込みを1枚に並べる', () => {
    renderDialog();
    expect(screen.getByText('書き出す')).toBeInTheDocument();
    expect(screen.getByText('読み込む')).toBeInTheDocument();
  });

  it('非 admin には読み込みを出さない', () => {
    // サーバー側でも 403 になるが、押せるボタンを出さない
    renderDialog(false);
    expect(screen.getByText('書き出す')).toBeInTheDocument();
    expect(screen.queryByText('読み込む')).not.toBeInTheDocument();
  });

  it('用途を選んで書き出す', async () => {
    mockDownload.mockResolvedValue({ blob: new Blob(['x']), filename: 'ta-tags.csv' });
    renderDialog();
    await userEvent.click(screen.getByLabelText('その他ツール用（BOM なし・LF）'));
    await userEvent.click(screen.getByRole('button', { name: /書き出す$/ }));
    await waitFor(() => expect(mockDownload).toHaveBeenCalledWith('tags', 'plain', undefined));
  });

  it('絞り込んでいなければ範囲の選択肢を出さず、全件を書き出す', () => {
    renderDialog();
    expect(screen.queryByRole('radiogroup', { name: '書き出す範囲' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '全タグを書き出す' })).toBeInTheDocument();
  });

  it('絞り込み中は、その行だけの書き出しが最初から選ばれる', async () => {
    mockDownload.mockResolvedValue({ blob: new Blob(['x']), filename: 'ta-tags.csv' });
    renderDialog(true, { ids: [3, 5], total: 48 });
    expect(screen.getByRole('radio', { name: '絞り込み中のタグ（2件）' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: '絞り込み中の 2件を書き出す' }));
    await waitFor(() => expect(mockDownload).toHaveBeenCalledWith('tags', 'excel', [3, 5]));
  });

  it('絞り込み中でも、すべてを選べば全件を書き出す', async () => {
    mockDownload.mockResolvedValue({ blob: new Blob(['x']), filename: 'ta-tags.csv' });
    renderDialog(true, { ids: [3, 5], total: 48 });
    await userEvent.click(screen.getByRole('radio', { name: 'すべてのタグ（48件）' }));
    await userEvent.click(screen.getByRole('button', { name: '全タグを書き出す' }));
    await waitFor(() => expect(mockDownload).toHaveBeenCalledWith('tags', 'excel', undefined));
  });

  it('絞り込みの結果が 0 件なら押せない。すべてに切り替えれば押せる', async () => {
    renderDialog(true, { ids: [], total: 48 });
    expect(screen.getByRole('button', { name: '絞り込み中の 0件を書き出す' })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'すべてのタグ（48件）' }));
    expect(screen.getByRole('button', { name: '全タグを書き出す' })).toBeEnabled();
  });

  it('下見の前は取り込みボタンを押せない', async () => {
    renderDialog();
    expect(screen.getByRole('button', { name: '取り込む' })).toBeDisabled();
  });

  it('ファイルを選んで下見すると差分が出て、取り込めるようになる', async () => {
    mockPreview.mockResolvedValue(planOf());
    renderDialog();
    await userEvent.upload(screen.getByTestId('master-csv-file'), csvFile());
    await userEvent.click(screen.getByRole('button', { name: /下見する/ }));
    await waitFor(() => expect(screen.getByRole('table')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '取り込む' })).toBeEnabled();
  });

  it('同じファイルを選び直しても選択として扱える', async () => {
    // input の value をリセットしないと、直したファイルを選び直しても change が起きない
    mockPreview.mockResolvedValue(planOf());
    renderDialog();
    const input = screen.getByTestId('master-csv-file') as HTMLInputElement;
    await userEvent.upload(input, csvFile());
    expect(input.value).toBe('');
    await userEvent.upload(input, csvFile());
    expect(screen.getAllByText('tags.csv')).toHaveLength(1);
  });

  it('「閉じる」はスクロールする本文の外に置く', () => {
    renderDialog();
    expect(screen.getByTestId('modal-scroll-body')).not.toContainElement(
      screen.getByRole('button', { name: '閉じる' })
    );
  });

  it('エラーがあれば取り込めないまま全件見せる', async () => {
    mockPreview.mockResolvedValue(
      planOf({ errors: [{ line: 2, column: 'id', message: 'id 99 のタグは存在しません' }] })
    );
    renderDialog();
    await userEvent.upload(screen.getByTestId('master-csv-file'), csvFile());
    await userEvent.click(screen.getByRole('button', { name: /下見する/ }));
    await waitFor(() => expect(screen.getByText('id 99 のタグは存在しません')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: '取り込む' })).toBeDisabled();
  });

  it('バックアップは既定で入っており、外すと警告を出す', async () => {
    renderDialog();
    const checkbox = screen.getByLabelText('取り込む前にデータベースをバックアップする');
    expect(checkbox).toBeChecked();
    await userEvent.click(checkbox);
    expect(screen.getByText(/元に戻す手段がなくなります/)).toBeInTheDocument();
  });

  it('取り込みが終わったらバックアップ名を見せる', async () => {
    mockPreview.mockResolvedValue(planOf());
    mockApply.mockResolvedValue(planOf({ backupFile: 'ta-backup-20260901-120000.db' }));
    renderDialog();
    await userEvent.upload(screen.getByTestId('master-csv-file'), csvFile());
    await userEvent.click(screen.getByRole('button', { name: /下見する/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: '取り込む' })).toBeEnabled());
    await userEvent.click(screen.getByRole('button', { name: '取り込む' }));
    await waitFor(() =>
      expect(screen.getByText(/ta-backup-20260901-120000\.db/)).toBeInTheDocument()
    );
  });

  it('注意書きを出す（undo が無い操作なので失われるものを先に伝える）', () => {
    renderDialog();
    expect(screen.getByText(/CSV から行を消してもタグは削除されません/)).toBeInTheDocument();
    expect(screen.getByText(/CSV UTF-8/)).toBeInTheDocument();
  });
});
