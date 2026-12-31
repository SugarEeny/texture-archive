import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagRemapDialog } from './TagRemapDialog';
import type {
  TagCategoryWithCount,
  TagDetail,
  TagRemapPreview,
  TagRemapPreviewTarget
} from '@/services/api';

const makeCategories = (): TagCategoryWithCount[] => [
  { id: 1, name: 'キャラクター', autoSplit: false, tagCount: 5 },
  { id: 2, name: 'ジャンル', autoSplit: false, tagCount: 3 }
];

const makeTag = (over: Partial<TagDetail> & Pick<TagDetail, 'id' | 'name'>): TagDetail => ({
  categoryId: 1,
  adult: false,
  primaryParentId: null,
  primaryParentTitle: null,
  parentIds: [],
  usageCount: 0,
  aliases: [],
  ...over
});

const makeTags = (): TagDetail[] => [
  makeTag({ id: 10, name: '魔法少女', usageCount: 12 }),
  makeTag({ id: 11, name: '美少女', usageCount: 8 }),
  makeTag({ id: 12, name: 'バトル', categoryId: 2, usageCount: 3 })
];

const makeTarget = (over: Partial<TagRemapPreviewTarget> = {}): TagRemapPreviewTarget => ({
  toTagId: 11,
  moved: 9,
  merged: 3,
  annotationMoved: 0,
  annotationMerged: 0,
  ...over
});

const makePreview = (over: Partial<TagRemapPreview> = {}): TagRemapPreview => ({
  ops: [
    {
      fromTagId: 10,
      fromTitle: '魔法少女',
      assignmentCount: 12,
      annotationCount: 0,
      targets: [makeTarget()],
      totalMoved: 9,
      totalMerged: 3
    }
  ],
  totalMoved: 9,
  totalMerged: 3,
  ...over
});

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  fromTag: makeTags()[0],
  categories: makeCategories(),
  allTags: makeTags(),
  onPreview: vi.fn().mockResolvedValue(makePreview()),
  onApply: vi.fn().mockResolvedValue(undefined)
};

async function renderDialog(props: Partial<typeof defaultProps> = {}) {
  const merged = { ...defaultProps, ...props };
  await act(async () => {
    render(<TagRemapDialog {...merged} />);
  });
  return merged;
}

/** 候補パネルから引き継ぎ先を選ぶ */
async function pickTarget(name: string) {
  await userEvent.click(screen.getByRole('button', { name: `+ ${name}` }));
}

const previewButton = () => screen.getByRole('button', { name: '件数を確認' });
const applyButton = () => screen.getByRole('button', { name: '実行する' });

describe('TagRemapDialog', () => {
  it('open=false のときコンテンツが表示されない', async () => {
    await renderDialog({ open: false });
    expect(screen.queryByText('タグの統合・分割')).not.toBeInTheDocument();
  });

  it('元タグの名前が表示される', async () => {
    await renderDialog();
    expect(screen.getByTestId('tag-remap-from')).toHaveTextContent('魔法少女');
  });

  // 自己統合はサーバーが 400 で弾くので、そもそも選ばせない
  it('元タグ自身は引き継ぎ先の候補に出ない', async () => {
    await renderDialog();
    expect(screen.queryByRole('button', { name: '+ 魔法少女' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ 美少女' })).toBeInTheDocument();
  });

  it('引き継ぎ先を選ばないと下見も実行もできない', async () => {
    await renderDialog();
    expect(previewButton()).toBeDisabled();
    expect(applyButton()).toBeDisabled();
  });

  // undo が無いので「押した瞬間に適用される」導線を作らない
  it('引き継ぎ先を選んでも下見をするまで実行できない', async () => {
    await renderDialog();
    await pickTarget('美少女');
    expect(previewButton()).toBeEnabled();
    expect(applyButton()).toBeDisabled();
  });

  it('下見をすると実行できるようになる', async () => {
    await renderDialog();
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
  });

  it('ボタンはスクロールする本文の外に残り、下見の件数は見える位置まで動かす', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    await renderDialog();
    await pickTarget('美少女');
    scroll.mockClear();
    await userEvent.click(previewButton());
    const moved = await screen.findByTestId('tag-remap-moved');
    expect(scroll.mock.instances).toContain(moved.parentElement);
    const body = screen.getByTestId('modal-scroll-body');
    expect(body).toContainElement(moved);
    expect(body).not.toContainElement(applyButton());
    scroll.mockRestore();
  });

  // totalMoved だけ出すと「作品が減った」と誤解されるので必ず両方出す
  it('下見の結果に増える付与と重複として統合される付与の両方が出る', async () => {
    await renderDialog();
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    expect(await screen.findByTestId('tag-remap-moved')).toHaveTextContent('9');
    expect(screen.getByTestId('tag-remap-merged')).toHaveTextContent('3');
  });

  it('注釈の件数も下見に出る', async () => {
    const onPreview = vi.fn().mockResolvedValue(
      makePreview({
        ops: [
          {
            fromTagId: 10,
            fromTitle: '魔法少女',
            assignmentCount: 12,
            annotationCount: 7,
            targets: [makeTarget({ annotationMoved: 5, annotationMerged: 2 })],
            totalMoved: 9,
            totalMerged: 3
          }
        ]
      })
    );
    await renderDialog({ onPreview });
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    expect(await screen.findByTestId('tag-remap-annotation')).toHaveTextContent('5');
    expect(screen.getByTestId('tag-remap-annotation')).toHaveTextContent('2');
  });

  it('引き継ぎ先が1つのときは主たる引き継ぎ先の選択が出ない', async () => {
    await renderDialog();
    await pickTarget('美少女');
    expect(screen.queryByRole('radiogroup', { name: '主たる引き継ぎ先' })).not.toBeInTheDocument();
  });

  it('引き継ぎ先が2つ以上のときは主たる引き継ぎ先の選択が出る', async () => {
    await renderDialog();
    await pickTarget('美少女');
    await pickTarget('バトル');
    expect(screen.getByRole('radiogroup', { name: '主たる引き継ぎ先' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('下見のあと実行すると onApply が写像とともに呼ばれる', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onApply });
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith({
      fromTagId: 10,
      toTagIds: [11],
      keepAlias: true
    });
  });

  // 引き継ぎ先が1つのときはサーバーが toTagIds[0] を使うので送らない
  it('引き継ぎ先が2つ以上のときだけ primaryToTagId が送られる', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onApply });
    await pickTarget('美少女');
    await pickTarget('バトル');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ toTagIds: [11, 12], primaryToTagId: 11, keepAlias: false })
    );
  });

  it('主たる引き継ぎ先を選び直すと primaryToTagId が変わる', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onApply });
    await pickTarget('美少女');
    await pickTarget('バトル');
    await userEvent.click(screen.getByRole('radio', { name: 'バトル' }));
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ primaryToTagId: 12 }));
  });

  it('分割（引き継ぎ先が 2 つ以上）では、別名を残すチェックが外れる。自分で選んだら、その後は変えない', async () => {
    await renderDialog();
    const keepAlias = screen.getByRole('checkbox', { name: '元のタグ名を別名として残す' });
    await pickTarget('美少女');
    expect(keepAlias).toBeChecked();
    await pickTarget('バトル');
    expect(keepAlias).not.toBeChecked();
    await userEvent.click(keepAlias);
    expect(keepAlias).toBeChecked();
    await userEvent.click(screen.getByLabelText('バトル を削除'));
    expect(keepAlias).toBeChecked();
  });

  it('元のタグ名を別名として残すのチェックを外すと keepAlias=false で送られる', async () => {
    const onApply = vi.fn().mockResolvedValue(undefined);
    await renderDialog({ onApply });
    await pickTarget('美少女');
    await userEvent.click(screen.getByRole('checkbox', { name: '元のタグ名を別名として残す' }));
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({ keepAlias: false }));
  });

  // 見た件数と実行内容がずれるのが最悪なので、写像を変えたら下見をやり直させる
  it('下見のあと引き継ぎ先を変えると実行できなくなる', async () => {
    await renderDialog();
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await pickTarget('バトル');
    expect(applyButton()).toBeDisabled();
    expect(screen.queryByTestId('tag-remap-moved')).not.toBeInTheDocument();
  });

  it('下見のエラーメッセージがダイアログに出る', async () => {
    const onPreview = vi.fn().mockRejectedValue(new Error('タグが見つかりません'));
    await renderDialog({ onPreview });
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    expect(await screen.findByText('タグが見つかりません')).toBeInTheDocument();
  });

  it('実行のエラーメッセージがダイアログに出る', async () => {
    const onApply = vi.fn().mockRejectedValue(new Error('別名がタグ名と衝突しています'));
    await renderDialog({ onApply });
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    expect(await screen.findByText('別名がタグ名と衝突しています')).toBeInTheDocument();
  });

  it('実行が成功するとダイアログが閉じる', async () => {
    const onOpenChange = vi.fn();
    await renderDialog({ onOpenChange });
    await pickTarget('美少女');
    await userEvent.click(previewButton());
    await waitFor(() => expect(applyButton()).toBeEnabled());
    await userEvent.click(applyButton());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
