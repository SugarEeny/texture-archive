/**
 * 責務: ギャラリー「差分」タブの中身。状態行 + 空状態 + グループ一覧 + グループ外の折りたたみ +
 *       選択モードの下部帯を束ね、選択（useDiffPageSelection）・選択モード・再計算の確認段の
 *       state を持つ
 * 利用元: ViewerBodyModals
 * 依存: useDiffPageSelection / ViewerDiffStateRow / ViewerDiffEmptyState /
 *       ViewerDiffRecomputeConfirm / ViewerDiffGroupSection / ViewerDiffUngroupedSection /
 *       ViewerDiffSelectionBar / utils/diffGroups（diffPageKey / findDiffGroupOf /
 *       groupedPagesOf / countGroupedPages / pageRangeLabel）/ useAuth（isAdmin）
 * 注意: `diffGroups` は `useDiffGroups` の戻り値（`ViewerAttributeListBody` と同型に narrow）。
 *       楽観更新はしない — `edit` / `recompute` はサーバ応答で `diffGroups.data` が丸ごと
 *       置き換わるので、成功後は選択を空にするだけでよい（グループ構造が変わった選択を
 *       残す意味が無い）。再計算が 409（手動修正あり）を返したら確認段を挟み、確定で
 *       `recompute(true)` を呼ぶ（`none` は `diffGroupsEditedAt` を持ち得ないため conflict に
 *       ならない — 空状態の「今すぐ計算」も同じ経路で安全）。見出しの番号は配列の
 *       index + 1（`groupNo` は欠番があり得るため使わない。`utils/diffGroups.ts` 参照）。
 */
import { useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useDiffPageSelection } from '../../../hooks/viewer/useDiffPageSelection';
import { ViewerDiffStateRow } from './ViewerDiffStateRow';
import { ViewerDiffEmptyState } from './ViewerDiffEmptyState';
import { ViewerDiffRecomputeConfirm } from './ViewerDiffRecomputeConfirm';
import { ViewerDiffGroupSection } from './ViewerDiffGroupSection';
import { ViewerDiffUngroupedSection } from './ViewerDiffUngroupedSection';
import { ViewerDiffSelectionBar } from './ViewerDiffSelectionBar';
import {
  diffPageKey,
  findDiffGroupOf,
  groupedPagesOf,
  countGroupedPages,
  pageRangeLabel
} from '../../../utils/diffGroups';
import type { useDiffGroups } from '../../../hooks/viewer/useDiffGroups';
import type { DiffGroupPageRef } from '../../../types/diffGroups';

interface Props {
  contentId: number;
  totalPages: number;
  currentPage: number;
  diffGroups: Pick<
    ReturnType<typeof useDiffGroups>,
    'loaded' | 'data' | 'groups' | 'memberContentIds' | 'status' | 'edited' | 'edit' | 'recompute'
  >;
  variantLabelFor: (contentId: number) => string | undefined;
  onGoto: (page: number) => void;
  onGotoVariant: (contentId: number, page: number) => void;
}

function ungroupedPagesOf(
  groups: Props['diffGroups']['groups'],
  contentId: number,
  totalPages: number
): number[] {
  const grouped = groupedPagesOf(groups, contentId);
  const result: number[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (!grouped.has(p)) result.push(p);
  }
  return result;
}

export function ViewerDiffListBody({
  contentId,
  totalPages,
  currentPage,
  diffGroups,
  variantLabelFor,
  onGoto,
  onGotoVariant
}: Props) {
  const { isAdmin: canEdit } = useAuth();
  const selection = useDiffPageSelection();
  const [selecting, setSelecting] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [truncated, setTruncated] = useState(false);
  // 保存 / 再計算の失敗。黙って何も起きないと「押せていない」と誤読される
  const [failure, setFailure] = useState<string | null>(null);

  const { loaded, data, groups, status, edited, edit, recompute } = diffGroups;
  const currentKey = useMemo(
    () => diffPageKey({ contentId, page: currentPage }),
    [contentId, currentPage]
  );
  const ungroupedPages = useMemo(
    () => ungroupedPagesOf(groups, contentId, totalPages),
    [groups, contentId, totalPages]
  );

  const handleToggleSelecting = () => {
    setSelecting((prev) => {
      if (prev) selection.clear();
      return !prev;
    });
  };

  const handleActivate = (ref: DiffGroupPageRef) => {
    if (selecting) {
      selection.toggle(ref);
      return;
    }
    if (ref.contentId === contentId) onGoto(ref.page);
    else onGotoVariant(ref.contentId, ref.page);
  };

  const runEdit = async (op: 'merge' | 'remove') => {
    setEditBusy(true);
    const ok = await edit(op, selection.refs);
    setEditBusy(false);
    if (ok) {
      selection.clear();
      setFailure(null);
    } else {
      setFailure('保存に失敗しました。もう一度お試しください。');
    }
  };

  const runRecompute = async (discardEdits?: boolean) => {
    setRecomputing(true);
    const outcome = await recompute(discardEdits);
    setRecomputing(false);
    if (outcome.ok) {
      setConfirmOpen(false);
      setTruncated(outcome.truncated);
      setFailure(null);
    } else if (outcome.reason === 'conflict') {
      setConfirmOpen(true);
    } else {
      // 一覧はそのまま残し、再計算ボタンは再度押せる
      setFailure('計算に失敗しました。もう一度お試しください。');
    }
  };

  const mergeDisabled = selection.count < 2;
  const removeDisabled = useMemo(
    () => !selection.refs.some((ref) => findDiffGroupOf(groups, ref.contentId, ref.page) !== null),
    [selection.refs, groups]
  );

  if (!loaded) return null;

  return (
    <div data-testid='diff-list-body' className='@container flex h-full flex-col'>
      <ViewerDiffStateRow
        status={status}
        groupCount={groups.length}
        pageCount={countGroupedPages(groups)}
        computedAt={data?.computedAt ?? null}
        edited={edited}
        canEdit={canEdit}
        selecting={selecting}
        onToggleSelecting={handleToggleSelecting}
        onRecompute={() => void runRecompute()}
        recomputing={recomputing}
      />
      <ViewerDiffRecomputeConfirm
        open={confirmOpen}
        onConfirm={() => void runRecompute(true)}
        onCancel={() => setConfirmOpen(false)}
        busy={recomputing}
      />
      {truncated && (
        <p className='px-4 pt-2 text-xs text-muted-foreground'>
          ページ数が多いため一部だけ調べました
        </p>
      )}
      {failure && (
        <p role='alert' className='px-4 pt-2 text-xs text-destructive'>
          {failure}
        </p>
      )}
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {status === 'none' && (
          <ViewerDiffEmptyState
            kind='none'
            canEdit={canEdit}
            onCompute={() => void runRecompute()}
            busy={recomputing}
          />
        )}
        {status === 'computed' && groups.length === 0 && (
          <ViewerDiffEmptyState
            kind='empty'
            canEdit={canEdit}
            onCompute={() => void runRecompute()}
            busy={recomputing}
          />
        )}
        {status === 'computed' && groups.length > 0 && (
          <div className='flex flex-col gap-4 p-4'>
            {groups.map((group, index) => (
              <ViewerDiffGroupSection
                key={group.groupNo}
                title={`グループ ${index + 1}`}
                count={group.pages.length}
                rangeLabel={pageRangeLabel(group)}
                pages={group.pages}
                currentKey={currentKey}
                selection={selecting ? selection : null}
                variantLabelFor={variantLabelFor}
                onActivate={handleActivate}
              />
            ))}
            <ViewerDiffUngroupedSection
              contentId={contentId}
              pages={ungroupedPages}
              currentPage={currentPage}
              selection={selecting ? selection : null}
              onActivate={handleActivate}
            />
          </div>
        )}
      </div>
      {selecting && (
        <ViewerDiffSelectionBar
          count={selection.count}
          onClear={selection.clear}
          onMerge={() => void runEdit('merge')}
          onRemove={() => void runEdit('remove')}
          mergeDisabled={mergeDisabled}
          removeDisabled={removeDisabled}
          busy={editBusy}
        />
      )}
    </div>
  );
}
