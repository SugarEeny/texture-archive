import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const background = vi.hoisted(() => ({
  tasks: [] as unknown[],
  refresh: vi.fn(),
  cancel: vi.fn()
}));
vi.mock('@/contexts/BackgroundTaskContext', () => ({ useBackgroundTasks: () => background }));
vi.mock('@/services/api', () => ({
  api: { getSourceCleanup: vi.fn(), getKeptSources: vi.fn(), startSourceCleanup: vi.fn() }
}));

import { api } from '@/services/api';
import { makeCleanupScan, makeKeptSource } from '@/test-utils/folderImportFixtures';
import type { TaskSnapshot } from '@/types/backgroundTasks';
import { FOLDER_IMPORT_TASK_LABELS, type SourceCleanupDto } from '@/types/folderImport';
import InboxFolderCleanupPage from './InboxFolderCleanupPage';

const mocked = vi.mocked(api);
const GB = 1024 ** 3;
const cleanup = (over: Partial<SourceCleanupDto> = {}): SourceCleanupDto => ({
  available: true,
  writeProblem: null,
  scans: [
    makeCleanupScan({ scanId: 1, rootPath: '購入', count: 1200, bytes: 3 * GB }),
    makeCleanupScan({ scanId: 2, rootPath: 'まとめ', count: 5, bytes: GB, notImportedCount: 7 }),
    makeCleanupScan({ scanId: 3, rootPath: '定期', deletedCount: 86 })
  ],
  ...over
});
const task = (over: Partial<TaskSnapshot> = {}) =>
  ({
    id: 'folder-import',
    label: FOLDER_IMPORT_TASK_LABELS.sourceDelete,
    status: 'running',
    startedAt: '2026-12-30T00:00:00.000Z',
    done: 2,
    total: 5,
    detail: '保存先と比べています: 夜明けの標本（40%）',
    etaMs: null,
    failures: [],
    failureCount: 0,
    counters: [
      { key: 'deleted', label: '消去済み（1.0 GB）', count: 1 },
      { key: 'kept', label: '消さなかった', count: 1 }
    ],
    recent: [],
    summary: null,
    ...over
  }) as TaskSnapshot;
const tree = () => (
  <MemoryRouter initialEntries={['/inbox/folders/cleanup']}>
    <InboxFolderCleanupPage />
  </MemoryRouter>
);
const setup = () => ({ ...render(tree()), user: userEvent.setup() });
const startButton = () => screen.findByRole('button', { name: '選んだ元ファイルを消す' });

beforeEach(() => {
  vi.resetAllMocks();
  background.tasks = [];
  background.cancel.mockResolvedValue(undefined);
  mocked.getSourceCleanup.mockResolvedValue(cleanup());
  mocked.getKeptSources.mockResolvedValue([]);
  mocked.startSourceCleanup.mockResolvedValue(task());
});

describe('InboxFolderCleanupPage', () => {
  it('フォルダを選び、確認してから始める。選んだフォルダと件数を送る', async () => {
    const { user } = setup();
    expect(await startButton()).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: '/import/まとめ' }));
    expect(screen.getByText('選択中: 1 フォルダ ・ 5 件 ・ 1.00 GB')).toBeInTheDocument();
    await user.click(await startButton());

    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByText('/import/まとめ の 5 件（1.00 GB）が対象です')
    ).toBeInTheDocument();
    expect(mocked.startSourceCleanup).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '元ファイルを消す' }));
    expect(mocked.startSourceCleanup).toHaveBeenCalledWith([2], 5, 'full');
    await waitFor(() => expect(background.refresh).toHaveBeenCalled());
  });

  it('大きさだけの比べ方を選べる。「同じ中身」のファイルも大きさだけにするかは別に選ぶ', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('checkbox', { name: '/import/購入' }));
    expect(screen.getByRole('radio', { name: /中身を全部比べる/ })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: /同じ中身/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /大きさだけ比べる/ }));
    const same = screen.getByRole('checkbox', { name: /同じ中身/ });
    expect(same).toBeChecked();
    await user.click(await startButton());
    const dialog = screen.getByRole('alertdialog');
    expect(
      within(dialog).getByText(/中身を比べるのは「同じ中身」のファイルだけ/)
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/気づかずに消します/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '元ファイルを消す' }));
    expect(mocked.startSourceCleanup).toHaveBeenLastCalledWith([1], 1200, 'size');

    // 次に始めるときは、中身を全部比べる方に戻っている
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /中身を全部比べる/ })).toBeChecked()
    );
    await user.click(screen.getByRole('checkbox', { name: '/import/購入' }));
    await user.click(screen.getByRole('radio', { name: /大きさだけ比べる/ }));
    await user.click(screen.getByRole('checkbox', { name: /同じ中身/ }));
    await user.click(await startButton());
    await user.click(screen.getByRole('button', { name: '元ファイルを消す' }));
    expect(mocked.startSourceCleanup).toHaveBeenLastCalledWith([1], 1200, 'size-all');
  });

  it('確認でやめたら何も始めない', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('checkbox', { name: '/import/購入' }));
    await user.click(await startButton());
    await user.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(mocked.startSourceCleanup).not.toHaveBeenCalled();
  });

  it('消せる件の無いフォルダは選べない', async () => {
    setup();
    expect(await screen.findByRole('checkbox', { name: '/import/定期' })).toBeDisabled();
    expect(screen.getByText('86 件')).toBeInTheDocument();
  });

  it('読み取り専用なら、理由を出して選べない', async () => {
    mocked.getSourceCleanup.mockResolvedValue(cleanup({ writeProblem: 'read-only' }));
    setup();
    expect(await screen.findByText(/読み取り専用でつながれているため/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '/import/購入' })).toBeDisabled();
    expect(await startButton()).toBeDisabled();
  });

  it('スキャンや取り込みの間は始められない', async () => {
    background.tasks = [task({ label: FOLDER_IMPORT_TASK_LABELS.scan })];
    setup();
    expect(await screen.findByRole('checkbox', { name: '/import/購入' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('フォルダのスキャンをしています');
  });

  it('始められなかったときは理由を出し、件数を取り直す', async () => {
    mocked.startSourceCleanup.mockRejectedValue(new Error('消せる件数が変わりました'));
    const { user } = setup();
    await user.click(await screen.findByRole('checkbox', { name: '/import/購入' }));
    await user.click(await startButton());
    await user.click(screen.getByRole('button', { name: '元ファイルを消す' }));
    expect(await screen.findByText('消せる件数が変わりました')).toBeInTheDocument();
    await waitFor(() => expect(mocked.getSourceCleanup).toHaveBeenCalledTimes(2));
  });

  it('実行中は進み具合を出し、止められる', async () => {
    background.tasks = [task()];
    const { user } = setup();
    expect(screen.getByText('保存先と比べています: 夜明けの標本（40%）')).toBeInTheDocument();
    expect(screen.getByText(/消去済み（1.0 GB） 1 件/)).toBeInTheDocument();
    expect(screen.getByText('消さなかった 1 件')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '止める' }));
    expect(background.cancel).toHaveBeenCalledWith('folder-import');
  });

  it('途中で止めたら、まだ確かめていない分を同じフォルダ・同じ比べ方で再開できる', async () => {
    const view = setup();
    await view.user.click(await screen.findByRole('checkbox', { name: '/import/まとめ' }));
    await view.user.click(screen.getByRole('radio', { name: /大きさだけ比べる/ }));
    await view.user.click(await startButton());
    await view.user.click(screen.getByRole('button', { name: '元ファイルを消す' }));
    background.tasks = [task()];
    view.rerender(tree());
    mocked.getSourceCleanup.mockResolvedValue(
      cleanup({ scans: [makeCleanupScan({ scanId: 2, count: 4, keptCount: 1, bytes: GB })] })
    );
    mocked.getKeptSources.mockResolvedValue([makeKeptSource()]);
    background.tasks = [task({ status: 'canceled' })];
    view.rerender(tree());

    expect(await screen.findByText('途中で止めました')).toBeInTheDocument();
    expect(screen.getByText('消さなかった 1 件')).toBeInTheDocument();
    await view.user.click(screen.getByRole('button', { name: '残り 3 件を再開する' }));
    expect(mocked.startSourceCleanup).toHaveBeenLastCalledWith([2], 4, 'size');
  });

  it('終わった後は、消さなかった件を理由で絞り込める。選び直すと一覧へ戻る', async () => {
    background.tasks = [task({ status: 'succeeded' })];
    mocked.getKeptSources.mockResolvedValue([
      makeKeptSource({ id: 1, sourcePath: '購入/a' }),
      makeKeptSource({ id: 2, sourcePath: '購入/b', reason: '作品がゴミ箱にあります' })
    ]);
    const { user } = setup();
    expect(await screen.findByText('1 件の元ファイルを消しました')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /再開する/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: '作品がゴミ箱にあります 1' }));
    expect(screen.queryByText('購入/a')).not.toBeInTheDocument();
    expect(screen.getByText('購入/b')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'フォルダを選び直す' }));
    expect(await startButton()).toBeInTheDocument();
  });

  it('消さなかった件が多いときは、50 件ずつ足す', async () => {
    mocked.getKeptSources.mockResolvedValue(
      Array.from({ length: 70 }, (_, i) => makeKeptSource({ id: i, sourcePath: `購入/${i}` }))
    );
    const { user } = setup();
    expect(await screen.findByText('購入/49')).toBeInTheDocument();
    expect(screen.queryByText('購入/50')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '続きを表示（あと 20 件）' }));
    expect(screen.getByText('購入/69')).toBeInTheDocument();
  });
});
