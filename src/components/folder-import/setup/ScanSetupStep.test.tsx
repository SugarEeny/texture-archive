import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/services/api', () => ({
  api: { getFolderImportFolders: vi.fn(), getFolderImportSample: vi.fn() }
}));
vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({
    contentTypes: [
      { id: 'manga', name: '漫画' },
      { id: 'image', name: '画像' },
      { id: 'article', name: '記事' }
    ],
    maturityRatings: [
      { id: 'all', name: '全年齢' },
      { id: 'r18', name: 'R18' }
    ],
    platforms: [
      { id: '3', name: '星見ストア', type: 'purchase' },
      { id: '4', name: '星見広場', type: 'social_media' }
    ]
  })
}));

import { api } from '@/services/api';
import type { FolderImportScanDto, FolderImportStatusDto } from '@/types/folderImport';
import { ImportScanHistory } from './ImportScanHistory';
import { ScanSetupStep } from './ScanSetupStep';

const getFolders = vi.mocked(api.getFolderImportFolders);
const getSample = vi.mocked(api.getFolderImportSample);
const scan = {
  id: 9,
  rootPath: '購入',
  contentTypeId: 'image',
  route: 'purchase',
  platformId: 3,
  unit: 'id',
  fallbackRatingId: 'r18',
  compareMode: 'full',
  status: 'ready',
  itemCount: 100,
  selectedCount: 40,
  doneCount: 10
} as FolderImportScanDto;

function setup(over: Partial<FolderImportStatusDto> = {}, busy = false) {
  const props = { onScan: vi.fn(), onOpenScan: vi.fn() };
  const status = { root: { available: true, writable: false }, scans: [], ...over };
  render(<ScanSetupStep status={status as FolderImportStatusDto} busy={busy} {...props} />);
  return { ...props, user: userEvent.setup() };
}

beforeEach(() => {
  vi.clearAllMocks();
  getFolders.mockImplementation(async (path) =>
    path === ''
      ? [
          { name: '購入', relPath: '購入' },
          { name: 'まとめ', relPath: 'まとめ' }
        ]
      : []
  );
  getSample.mockResolvedValue([
    {
      name: '98765432_p0.jpg',
      externalId: '98765432',
      page: 0,
      unitName: '98765432',
      unitFileCount: 3,
      blocked: null
    }
  ]);
});

describe('ScanSetupStep', () => {
  it('作品形式を選ぶまで始められない。選ぶと見本が出て、設定どおりに走査を始める', async () => {
    const { user, onScan } = setup();
    await user.click(await screen.findByRole('button', { name: 'まとめ' }));
    const start = screen.getByRole('button', { name: 'このフォルダをスキャンする' });
    expect(start).toBeDisabled();
    expect(screen.queryByRole('radio', { name: '記事' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^ファイルごと/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^フォルダごと/ })).not.toBeChecked();
    expect(screen.queryByRole('radio', { name: /同じ ID のファイルをまとめる/ })).toBeNull();
    await user.click(screen.getByRole('radio', { name: '漫画' }));
    const table = await screen.findByRole('table');
    expect(within(table).getByText('98765432（3 件）')).toBeInTheDocument();
    await user.click(start);
    expect(onScan).toHaveBeenCalledWith({
      rootPath: 'まとめ',
      contentTypeId: 'manga',
      route: 'purchase',
      platformId: null,
      unit: 'id',
      fallbackRatingId: null,
      compareMode: 'quick'
    });
  });

  it('レーティングが未設定の間だけ、見え方の注意を出す', async () => {
    const { user } = setup();
    const warning = /視聴制限のあるユーザーにも表示される/;
    expect(screen.getByText(warning)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'R18' }));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });

  // 選び忘れると、ID が同じでも 1 件も一致しない（実際に起きた）
  it('プラットフォームが未選択の間だけ、欄の色と注意で知らせる。未選択でも走査はできる', async () => {
    const { user } = setup();
    const warning = /ID が同じでも一致しません/;
    const field = () => screen.getByRole('combobox', { name: 'プラットフォーム' });
    expect(screen.getByText(warning)).toBeInTheDocument();
    expect(field()).toHaveClass('border-warning');
    await user.click(screen.getByRole('radio', { name: '漫画' }));
    expect(screen.getByRole('button', { name: 'このフォルダをスキャンする' })).toBeEnabled();
    await user.click(field());
    await user.click(await screen.findByRole('option', { name: '星見ストア' }));
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
    expect(field()).not.toHaveClass('border-warning');
  });

  it('プラットフォームを選ぶと、入手経路をその種類に合わせる。後から手で変えられ、外しても戻さない', async () => {
    const { user } = setup();
    const route = (name: string) => screen.getByRole('radio', { name });
    expect(route('購入')).toBeChecked();
    await user.click(screen.getByRole('combobox', { name: 'プラットフォーム' }));
    await user.click(await screen.findByRole('option', { name: '星見広場' }));
    expect(route('SNS')).toBeChecked();
    await user.click(route('定期購読'));
    expect(route('定期購読')).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'プラットフォームをクリア' }));
    expect(route('定期購読')).toBeChecked();
  });

  it('走査の履歴に、照合に使ったプラットフォームを出す', () => {
    render(
      <ImportScanHistory
        scans={[scan, { ...scan, id: 10, rootPath: 'まとめ', platformId: null }]}
        onOpen={vi.fn()}
      />
    );
    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText(/星見ストア/)).toBeInTheDocument();
    expect(within(second).getByText('プラットフォーム未選択')).toHaveClass('text-warning');
  });

  it('前に走査したフォルダを選ぶと、そのときの設定に戻る', async () => {
    const { user, onScan, onOpenScan } = setup({ scans: [scan] });
    await user.click(await screen.findByRole('button', { name: '購入' }));
    expect(screen.getByRole('radio', { name: '画像' })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^中身を全部比べる/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'このフォルダをもう一度スキャンする' }));
    expect(onScan.mock.calls[0][0]).toMatchObject({ platformId: 3, unit: 'id' });
    expect(screen.getByText('確定 50')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '結果を開く' }));
    expect(onOpenScan).toHaveBeenCalledWith(9);
  });

  it('ほかの処理が走っている間は始められない', async () => {
    setup({ scans: [{ ...scan, rootPath: '' }] }, true);
    await waitFor(() => expect(getSample).toHaveBeenCalled());
    expect(
      screen.getByRole('button', { name: 'このフォルダをもう一度スキャンする' })
    ).toBeDisabled();
  });

  it('移行元がつながっていなければ、つなぎ方を出す。前の結果は開ける', async () => {
    setup({ root: { available: false, reason: 'missing' }, scans: [scan] });
    expect(screen.getByText(/:\/import:ro/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '結果を開く' })).toBeInTheDocument();
    expect(getFolders).not.toHaveBeenCalled();
  });
});
