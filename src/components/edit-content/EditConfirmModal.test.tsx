import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditConfirmModal } from './EditConfirmModal';
import type { ContentDiff } from '../../hooks/useContentDiff';
import { api } from '../../services/api';

const emptyDiff: ContentDiff = {
  changedFields: [],
  tagsAdded: [],
  tagsRemoved: [],
  creatorsAdded: [],
  creatorsRemoved: [],
  variantsToDelete: [],
  newVariantsCount: 0,
  hasFileChanges: false,
  hasRebuildChanges: false,
  hasThumbnailChanges: false,
  hasSlotLabelChanges: false,
  hasVariantMetaChanges: false,
  hasDestructiveChanges: false,
  hasAnyChanges: false,
  variantDiffs: []
};

type Diff = Parameters<typeof EditConfirmModal>[0]['diff'];

async function show(diff: Diff, extra: { isSubmitting?: boolean; onConfirm?: () => void } = {}) {
  await act(async () => {
    render(
      <EditConfirmModal
        open={true}
        onOpenChange={vi.fn()}
        diff={diff}
        onConfirm={extra.onConfirm ?? vi.fn()}
        isSubmitting={extra.isSubmitting ?? false}
      />
    );
  });
}

describe('EditConfirmModal', () => {
  it('open=false のとき何も表示しない', async () => {
    await act(async () => {
      render(
        <EditConfirmModal
          open={false}
          onOpenChange={vi.fn()}
          diff={emptyDiff}
          onConfirm={vi.fn()}
          isSubmitting={false}
        />
      );
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('タイトルだけの変更: 集計文・旧新・「更新する」で、警告欄は無い', async () => {
    await show({
      ...emptyDiff,
      changedFields: [
        { key: 'title', label: 'タイトル', oldValue: '旧タイトル', newValue: '新タイトル' }
      ],
      hasAnyChanges: true
    });
    expect(screen.getByText('変更内容の確認')).toBeInTheDocument();
    expect(screen.getByText('1 項目の変更')).toBeInTheDocument();
    expect(screen.getByText('旧タイトル')).toBeInTheDocument();
    expect(screen.getByText('新タイトル')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '更新する' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('タグの追加・削除を出す', async () => {
    await show({ ...emptyDiff, tagsAdded: ['タグB'], tagsRemoved: ['タグA'], hasAnyChanges: true });
    expect(screen.getByText('タグB')).toBeInTheDocument();
    expect(screen.getByText('タグA')).toBeInTheDocument();
  });

  it('削除ありなら「削除して更新する」で、警告はスクロール領域の外（固定）にある', async () => {
    await show({
      ...emptyDiff,
      changedFields: [{ key: 'title', label: 'タイトル', oldValue: 'a', newValue: 'b' }],
      variantsToDelete: [{ contentId: 10, label: 'DLC1' }],
      hasDestructiveChanges: true,
      hasAnyChanges: true
    });
    expect(screen.getByRole('button', { name: '削除して更新する' })).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('DLC1');
    const scroller = screen.getByText('タイトル').closest('.overflow-y-auto');
    expect(scroller).not.toBeNull();
    expect(scroller?.contains(alert)).toBe(false);
  });

  it('ファイル再構築の警告を出す', async () => {
    await show({
      ...emptyDiff,
      hasFileChanges: true,
      hasRebuildChanges: true,
      hasAnyChanges: true
    });
    expect(screen.getByText('ファイルを再構築します')).toBeInTheDocument();
  });

  it('再構築があり carryInput を渡すと、ブックマークの行方を取って警告欄に出す', async () => {
    const zero = { keep: 0, match: 0, delete: 0 };
    const spy = vi.spyOn(api, 'getBookmarkCarryPreview').mockResolvedValue({
      items: [
        {
          contentId: 5,
          bookmarkId: 1,
          kind: 'page',
          fileIndex: 0,
          positionStart: 2,
          positionEnd: null,
          comment: 'ここが好き',
          outcome: 'delete',
          reason: 'no_counterpart'
        }
      ],
      counts: { keep: 0, match: 0, delete: 1 },
      others: zero
    });
    await act(async () => {
      render(
        <EditConfirmModal
          open={true}
          onOpenChange={vi.fn()}
          diff={{
            ...emptyDiff,
            hasFileChanges: true,
            hasRebuildChanges: true,
            hasAnyChanges: true
          }}
          onConfirm={vi.fn()}
          isSubmitting={false}
          carryInput={{
            contentId: 5,
            contentTypeId: 'manga',
            mainSlotFiles: [],
            slots: { existingSlots: [] },
            archiveEntriesPerSlot: {}
          }}
        />
      );
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('ブックマークの行方')).toBeInTheDocument();
    expect(screen.getByText('ここが好き')).toBeInTheDocument();
    spy.mockRestore();
  });

  it('記事は件数つきの見出しで出し、0 件の種類と記事なしは出さない', async () => {
    await show({
      ...emptyDiff,
      hasAnyChanges: true,
      articleChanges: { added: ['新記事'], updated: [], removed: ['古', '別'], mainBody: false }
    });
    expect(screen.getByText('追加（1）')).toBeInTheDocument();
    expect(screen.getByText('削除（2）')).toBeInTheDocument();
    expect(screen.queryByText(/更新（/)).toBeNull();
  });

  it('記事の変更が無ければ記事の節を出さない', async () => {
    await show({
      ...emptyDiff,
      articleChanges: { added: [], updated: [], removed: [], mainBody: false }
    });
    expect(screen.queryByText('記事')).toBeNull();
  });

  it('「更新する」を押すと onConfirm が呼ばれる', async () => {
    const onConfirm = vi.fn();
    await show({ ...emptyDiff, hasAnyChanges: true }, { onConfirm });
    await userEvent.click(screen.getByRole('button', { name: '更新する' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it('送信中は「更新中...」で押せない', async () => {
    await show({ ...emptyDiff, hasAnyChanges: true }, { isSubmitting: true });
    expect(screen.getByRole('button', { name: /更新中/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });
});
