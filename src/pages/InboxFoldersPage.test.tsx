import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const background = vi.hoisted(() => ({
  tasks: [] as unknown[],
  refresh: vi.fn(),
  cancel: vi.fn()
}));
vi.mock('@/contexts/BackgroundTaskContext', () => ({ useBackgroundTasks: () => background }));
vi.mock('@/components/folder-import/setup/ScanSetupStep', () => ({
  ScanSetupStep: () => <p>スキャンの設定の中身</p>
}));
vi.mock('@/components/folder-import/match/MatchStep', () => ({
  MatchStep: ({ onProceed }: { onProceed: () => void }) => (
    <button type='button' onClick={onProceed}>
      確認へ
    </button>
  )
}));
vi.mock('@/services/api', () => ({
  api: {
    getInboxTags: vi.fn(),
    getFolderImportStatus: vi.fn(),
    getFolderImportPreview: vi.fn(),
    getLatestFolderImportRun: vi.fn(),
    getFolderImportFailures: vi.fn(),
    startFolderImportRun: vi.fn(),
    resumeFolderImportRun: vi.fn(),
    retryFailedFolderImport: vi.fn(),
    discardFolderImportRun: vi.fn()
  }
}));

import { api } from '@/services/api';
import { makeImportRun } from '@/test-utils/folderImportFixtures';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import type { FolderImportPreviewDto } from '@/types/folderImport';
import InboxFoldersPage from './InboxFoldersPage';

const mocked = vi.mocked(api);
const GB = 1024 ** 3;
const preview = (over: Partial<FolderImportPreviewDto> = {}): FolderImportPreviewDto => ({
  groups: [{ decision: 'target', matchKind: 'id', count: 12, bytes: 3 * GB }],
  total: 12,
  variantCount: 0,
  bytes: 3 * GB,
  rebuiltBytes: GB,
  freeBytes: 50 * GB,
  newOwnerCount: 0,
  unknownOwnerCount: 0,
  sourceWritable: false,
  ...over
});
const task = (over: Partial<TaskSnapshot>) =>
  ({
    id: 'folder-import',
    label: 'フォルダからの取り込み',
    status: 'running',
    startedAt: '2026-12-29T00:00:00.000Z',
    done: 3,
    total: 12,
    detail: null,
    etaMs: null,
    failures: [],
    failureCount: 0,
    recent: [],
    summary: null,
    ...over
  }) as TaskSnapshot;

const tree = (path: string) => (
  <MemoryRouter initialEntries={[path]}>
    <InboxFoldersPage />
  </MemoryRouter>
);
const setup = (path = '/inbox/folders') => ({ ...render(tree(path)), user: userEvent.setup() });

beforeEach(() => {
  vi.resetAllMocks();
  background.tasks = [];
  background.cancel.mockResolvedValue(undefined);
  mocked.getFolderImportStatus.mockResolvedValue({
    root: { available: true, writable: false },
    scans: [{ id: 1, itemCount: 12, route: 'purchase', rootPath: '購入' }]
  } as never);
  mocked.getFolderImportPreview.mockResolvedValue(preview());
  mocked.getLatestFolderImportRun.mockResolvedValue(null);
  mocked.getFolderImportFailures.mockResolvedValue([]);
  mocked.getInboxTags.mockResolvedValue({ items: [] });
});

describe('InboxFoldersPage', () => {
  it('走査が無ければ設定から、あれば照合の確認から始まる', async () => {
    const first = setup();
    expect(await screen.findByRole('button', { name: '確認へ' })).toBeInTheDocument();
    first.unmount();
    mocked.getFolderImportStatus.mockResolvedValue({
      root: { available: true, writable: false },
      scans: []
    });
    setup();
    expect(await screen.findByText('スキャンの設定の中身')).toBeInTheDocument();
  });

  it('確認で件数を見てから始める。件数を添えて送る', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: '確認へ' }));
    await user.click(await screen.findByRole('button', { name: '12 件の取り込みを始める' }));
    expect(mocked.startFolderImportRun).toHaveBeenCalledWith(12);
    await waitFor(() => expect(background.refresh).toHaveBeenCalled());
  });

  it('元ファイルの片付けへ、見出しの横と、取り込みの結果から行ける', async () => {
    const cleanup = '/inbox/folders/cleanup';
    mocked.getLatestFolderImportRun.mockResolvedValue(makeImportRun({ done: 3 }));
    mocked.getFolderImportPreview.mockResolvedValue(preview({ total: 0, groups: [] }));
    setup('/inbox/folders?step=import');
    expect(await screen.findByRole('link', { name: '元ファイルの片付けへ' })).toHaveAttribute(
      'href',
      cleanup
    );
    expect(screen.getByRole('link', { name: '元ファイルの片付け' })).toHaveAttribute(
      'href',
      cleanup
    );
  });

  it('未登録のタグが残っていれば件数を知らせる。「出さない」にしたものは数えない', async () => {
    const tag = { collectedCount: 1, workCount: 0, platformIds: [1], hidden: false };
    mocked.getInboxTags.mockResolvedValue({
      items: [
        { ...tag, name: '制服' },
        { ...tag, name: '新着', hidden: true }
      ]
    });
    setup('/inbox/folders?step=import');
    expect(await screen.findByText('未登録のタグが 1 件あります')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'タグの取り込みで決める' })).toHaveAttribute(
      'href',
      '/inbox/tags'
    );
  });

  it('空きが足りなければ、始める前に知らせる', async () => {
    mocked.getFolderImportPreview.mockResolvedValue(preview({ freeBytes: GB / 2 }));
    setup('/inbox/folders?step=import');
    expect(await screen.findByRole('alert')).toHaveTextContent('保存先の空きが足りません');
  });

  it('始められなければ、理由を出す', async () => {
    mocked.startFolderImportRun.mockRejectedValue(new Error('取り込む件数が変わりました'));
    const { user } = setup('/inbox/folders?step=import');
    await user.click(await screen.findByRole('button', { name: '12 件の取り込みを始める' }));
    expect(await screen.findByText('取り込む件数が変わりました')).toBeInTheDocument();
  });

  it('実行中は、いまの作品の進みと残り時間の両方を出す', async () => {
    const detail = '夜空の散歩: 画像を解析しています（45 / 150）';
    background.tasks = [task({ detail, etaMs: 180_000 })];
    const view = setup();
    expect(await screen.findByText(detail)).toBeInTheDocument();
    expect(screen.getByText(/^残り/)).toBeInTheDocument();
    // 最初の作品に取りかかるまでも、何も出ない間を作らない
    background.tasks = [task({})];
    await act(async () => view.rerender(tree('/inbox/folders')));
    expect(screen.getByText('準備しています')).toBeInTheDocument();
  });

  it('実行中は進み具合を出し、終わると結果と失敗の理由に替わる', async () => {
    background.tasks = [task({})];
    const view = setup();
    expect(await screen.findByText('実行中')).toBeInTheDocument();
    await view.user.click(screen.getByRole('button', { name: '中止' }));
    expect(background.cancel).toHaveBeenCalledWith('folder-import');

    mocked.getLatestFolderImportRun.mockResolvedValue(makeImportRun({ done: 11, failed: 1 }));
    mocked.getFolderImportFailures.mockResolvedValue([
      { id: 5, sourcePath: '購入/b', unitKey: '', message: '書庫が壊れています' }
    ]);
    background.tasks = [task({ status: 'succeeded' })];
    await act(async () => view.rerender(tree('/inbox/folders')));
    expect(await screen.findByText('11 件を取り込みました')).toBeInTheDocument();
    expect(screen.getByText('書庫が壊れています')).toBeInTheDocument();
    await view.user.click(screen.getByRole('button', { name: '失敗した 1 件だけ再試行' }));
    expect(mocked.retryFailedFolderImport).toHaveBeenCalled();
  });

  it('途中で止まった取り込みが残っていれば、再開するか、やめるかを選ぶ', async () => {
    mocked.getLatestFolderImportRun.mockResolvedValue(
      makeImportRun({ status: 'interrupted', done: 5, remaining: 7 })
    );
    const { user } = setup('/inbox/folders?step=import');
    await user.click(await screen.findByRole('button', { name: '残り 7 件を再開する' }));
    expect(mocked.resumeFolderImportRun).toHaveBeenCalled();
    mocked.discardFolderImportRun.mockResolvedValue(7);
    await user.click(screen.getByRole('button', { name: '残りをやめて選び直す' }));
    expect(await screen.findByRole('button', { name: '確認へ' })).toBeInTheDocument();
  });
});
