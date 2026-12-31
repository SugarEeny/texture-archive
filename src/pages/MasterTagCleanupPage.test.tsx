import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterTagCleanupPage } from './MasterTagCleanupPage';
import { api } from '../services/api';
import { resetFilterTagDataForTest } from '../hooks/useFilterTagData';
import { clearAllCache } from '../hooks/useContentsCache';
import type { TagCategoryWithCount, TagDetail } from '../services/api';

vi.mock('../services/api');

const mockCategories: TagCategoryWithCount[] = [
  { id: 1, name: 'キャラクター', autoSplit: false, tagCount: 4 }
];

function tag(id: number, name: string, usageCount: number): TagDetail {
  return {
    id,
    name,
    categoryId: null,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount,
    aliases: []
  };
}

/** 1・3 が括弧を含む（＝棚卸しの対象）。2・4 は対象外 */
const mockTags: TagDetail[] = [
  tag(1, '佐藤太郎(制服)', 3),
  tag(2, '佐藤太郎', 10),
  tag(3, '太郎(作品A)', 4),
  tag(4, 'バトル', 1)
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue(mockCategories);
  vi.mocked(api.getAllTagsWithDetails).mockResolvedValue(mockTags);
  let nextId = 100;
  vi.mocked(api.createTag).mockImplementation(async ({ name }) => ({
    id: nextId++,
    name,
    categoryId: null,
    primaryParentId: null
  }));
  vi.mocked(api.applyTagRemap).mockResolvedValue({ ops: [], totalMoved: 0, totalMerged: 0 });
  // 保存後のキャッシュ無効化が触るモジュールレベルキャッシュの消費側なのでリセットする
  resetFilterTagDataForTest();
  clearAllCache();
});

async function renderPage() {
  await act(async () => {
    render(<MasterTagCleanupPage />);
  });
  await screen.findByText('佐藤太郎(制服)');
}

const runButton = () => screen.getByRole('button', { name: '選択した行を実行' });

async function selectAllAndConfirm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '全選択' }));
  await user.click(runButton());
  await user.click(screen.getByRole('button', { name: '実行する' }));
}

describe('MasterTagCleanupPage', () => {
  it('括弧を含むタグが行として並ぶ', async () => {
    await renderPage();
    expect(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '太郎(作品A) を選択' })).toBeInTheDocument();
  });

  it('括弧を含まないタグは行にならない', async () => {
    await renderPage();
    expect(screen.queryByRole('checkbox', { name: '佐藤太郎 を選択' })).not.toBeInTheDocument();
    expect(screen.queryByText('バトル')).not.toBeInTheDocument();
  });

  it('検出結果の分割先を行内で編集できる', async () => {
    const user = userEvent.setup();
    await renderPage();
    expect(screen.getByText('制服')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '制服 を分割先から外す' }));
    expect(screen.queryByText('制服')).not.toBeInTheDocument();
  });

  it('全選択・全解除で行の選択を切り替えられる', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    expect(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '太郎(作品A) を選択' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: '全解除' }));
    expect(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' })).not.toBeChecked();
  });

  it('選択が0件のとき実行できない', async () => {
    await renderPage();
    expect(runButton()).toBeDisabled();
  });

  it('実行前に影響する付与の合計件数を出す', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    // 3件 + 4件（行ごとに件数 API を撃たず usageCount を合計する）
    expect(screen.getByTestId('tag-cleanup-summary')).toHaveTextContent('合計 7 件');
    await user.click(runButton());
    expect(screen.getByTestId('tag-cleanup-confirm-summary')).toHaveTextContent('合計 7 件');
  });

  it('ゴミ箱の作品への付与があれば、合計に内数を添える', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([
      { ...mockTags[0], trashedCount: 1 },
      ...mockTags.slice(1)
    ]);
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    expect(screen.getByTestId('tag-cleanup-summary')).toHaveTextContent(
      '合計 7 件（うちゴミ箱 1件）'
    );
    await user.click(runButton());
    expect(screen.getByTestId('tag-cleanup-confirm-summary')).toHaveTextContent(
      '合計 7 件（うちゴミ箱 1件）'
    );
  });

  it('ゴミ箱の作品への付与が無ければ内数を添えない', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    expect(screen.getByTestId('tag-cleanup-summary')).not.toHaveTextContent('ゴミ箱');
  });

  it('未存在の分割先を先に作成してから写像を適用する', async () => {
    const user = userEvent.setup();
    await renderPage();
    await selectAllAndConfirm(user);
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalled());
    // 制服 / 太郎 / 作品A の3件。既存タグの 佐藤太郎 は作らない
    expect(vi.mocked(api.createTag).mock.calls.map(([arg]) => arg.name)).toEqual([
      '制服',
      '太郎',
      '作品A'
    ]);
    expect(vi.mocked(api.createTag).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.applyTagRemap).mock.invocationCallOrder[0]
    );
  });

  it('括弧の中から作るタグは「キャラと分けて付ける」カテゴリーにし、実行前に件数を出す', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue([
      ...mockCategories,
      { id: 7, name: 'コスチューム', autoSplit: true, tagCount: 0 }
    ]);
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '全選択' }));
    await user.click(runButton());
    expect(screen.getByTestId('tag-cleanup-confirm-summary')).toHaveTextContent(
      '新しく 3 件作成します（うち 2 件は「コスチューム」）'
    );
    await user.click(screen.getByRole('button', { name: '実行する' }));
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalled());
    expect(vi.mocked(api.createTag).mock.calls.map(([arg]) => arg)).toEqual([
      { name: '制服', categoryId: 7 },
      { name: '太郎', categoryId: null },
      { name: '作品A', categoryId: 7 }
    ]);
  });

  it('「キャラと分けて付ける」カテゴリーが複数あれば、どれにもしない', async () => {
    vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue([
      { id: 7, name: 'コスチューム', autoSplit: true, tagCount: 0 },
      { id: 8, name: '髪型', autoSplit: true, tagCount: 0 }
    ]);
    const user = userEvent.setup();
    await renderPage();
    await selectAllAndConfirm(user);
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalled());
    expect(vi.mocked(api.createTag).mock.calls.map(([arg]) => arg.categoryId)).toEqual([
      null,
      null,
      null
    ]);
  });

  it('分割先の作成に失敗したら写像を適用しない', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createTag).mockRejectedValue(new Error('その名前のタグが既に存在します'));
    await renderPage();
    await selectAllAndConfirm(user);
    expect(await screen.findByText('その名前のタグが既に存在します')).toBeInTheDocument();
    expect(api.applyTagRemap).not.toHaveBeenCalled();
  });

  it('選択した行の写像を1リクエストにまとめて送る', async () => {
    const user = userEvent.setup();
    await renderPage();
    await selectAllAndConfirm(user);
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalledTimes(1));
    const [ops] = vi.mocked(api.applyTagRemap).mock.calls[0];
    expect(ops).toEqual([
      { fromTagId: 1, toTagIds: [2, 100], keepAlias: false },
      { fromTagId: 3, toTagIds: [101, 102], keepAlias: false }
    ]);
  });

  it('編集した分割先が写像に反映される', async () => {
    const user = userEvent.setup();
    await renderPage();
    await user.click(screen.getByRole('button', { name: '制服 を分割先から外す' }));
    await user.click(screen.getByRole('checkbox', { name: '佐藤太郎(制服) を選択' }));
    await user.click(runButton());
    await user.click(screen.getByRole('button', { name: '実行する' }));
    await waitFor(() => expect(api.applyTagRemap).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.applyTagRemap).mock.calls[0][0]).toEqual([
      { fromTagId: 1, toTagIds: [2], keepAlias: true }
    ]);
    // 外した分割先は作成もされない
    expect(api.createTag).not.toHaveBeenCalled();
  });

  it('実行後に移動と統合の件数を両方見せる', async () => {
    const user = userEvent.setup();
    vi.mocked(api.applyTagRemap).mockResolvedValue({
      ops: [
        {
          fromTagId: 1,
          movedAssignments: 3,
          mergedAssignments: 1,
          movedAnnotations: 0,
          mergedAnnotations: 0
        },
        {
          fromTagId: 3,
          movedAssignments: 4,
          mergedAssignments: 0,
          movedAnnotations: 0,
          mergedAnnotations: 0
        }
      ],
      totalMoved: 7,
      totalMerged: 1
    });
    await renderPage();
    await selectAllAndConfirm(user);
    const banner = await screen.findByText(/新しく増える付与 7 件/);
    expect(banner).toHaveTextContent('重複として統合 1 件');
  });

  it('サーバーがスキップした写像の件数を出す', async () => {
    const user = userEvent.setup();
    vi.mocked(api.applyTagRemap).mockResolvedValue({
      ops: [
        {
          fromTagId: 1,
          movedAssignments: 3,
          mergedAssignments: 0,
          movedAnnotations: 0,
          mergedAnnotations: 0
        }
      ],
      totalMoved: 3,
      totalMerged: 0
    });
    await renderPage();
    await selectAllAndConfirm(user);
    expect(await screen.findByText(/スキップ 1 件/)).toBeInTheDocument();
  });

  it('読み込み中はスピナーを出す', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(() => new Promise(() => {}));
    vi.mocked(api.getTagCategoriesWithCount).mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      render(<MasterTagCleanupPage />);
    });
    expect(screen.getByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('括弧を含むタグが無いとき空状態を出す', async () => {
    vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([tag(4, 'バトル', 1)]);
    await act(async () => {
      render(<MasterTagCleanupPage />);
    });
    expect(await screen.findByText('括弧を含むタグはありません')).toBeInTheDocument();
  });
});
