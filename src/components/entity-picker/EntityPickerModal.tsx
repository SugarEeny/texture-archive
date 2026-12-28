/**
 * 責務: エンティティ（クリエイター / パブリッシャー / シリーズ）選択モーダルの組み立て。
 * 依存: useEntityPicker（状態の正）/ ヘッダー・一覧・フッター・作成フォームの各部品。
 *
 * 画面は1枚のモーダルの中で「一覧 ⇄ 作成」を差し替える（モーダルを重ねない）。
 * 重ねると背面の DismissableLayer と z 順の綱引きになり、外側クリックで両方閉じるため。
 * 作成導線は候補が0件のときだけ出す: 候補が並んでいる状態で作成ボタンを見せると、
 * 既存の人物を探さずに同名を作ってしまう。
 *
 * 選択モードは2種類。複数選べるのはクレジット（作者）欄だけで、サークル / パブリッシャー・
 * SNS 作者名・サブスク作者名のような**単一値の欄は `selectionMode='single'`** を渡す。
 * single は選択状態を一切経由せず、押した1人でそのまま確定して閉じる（クリック1回）。
 */
import { useEffect, useMemo } from 'react';
import { UnifiedModal } from '../UnifiedModal';
import { EntityPickerHeader } from './EntityPickerHeader';
import { EntityPickerGrid } from './EntityPickerGrid';
import { EntityPickerCompactList } from './EntityPickerCompactList';
import { EntityPickerFooter } from './EntityPickerFooter';
import { EntityPickerEmptyAction } from './EntityPickerEmptyAction';
import { EntityPickerCreateForm } from './EntityPickerCreateForm';
import { useEntityPicker } from '@/hooks/useEntityPicker';
import { useEntityPickerCommit } from '@/hooks/useEntityPickerCommit';
import { useMasterData } from '@/contexts/useMasterData';
import { usageBoundaryLabel } from '@/utils/entitySuggestions';
import type { EntitySuggestionItem } from '@/services/api/types';

interface EntityPickerModalBaseProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** ヘッダーの見出し。例「作者を選択」「シリーズを選択」 */
  title: string;
  /** 選択中の作品形式。'' なら総件数で並ぶ */
  contentTypeId: string;
  contentTypes: readonly { id: string; name: string }[];
  /** 候補から外す id。参照を安定させて渡すこと（毎レンダー新しい Set を作らない） */
  excludeIds?: ReadonlySet<number>;
  /** 'single' なら選んだ瞬間に確定して閉じる（単一値の欄向け）。既定は 'multiple' */
  selectionMode?: 'single' | 'multiple';
  /**
   * 重なりの層。別の UnifiedModal（ダイアログ）の中の欄から開くときは 'stacked'
   * （ダイアログの上に重ねる。戻るで一番上のモーダルだけ閉じる履歴は UnifiedModal が積む）。省略時は base
   */
  layer?: 'base' | 'stacked';
  /** 確定。選んだ候補を渡す。creator なら現在の役割も一緒に渡す */
  onCommit: (entities: EntitySuggestionItem[], roleId?: string) => void;
}

/**
 * kind ごとに required が変わるので判別ユニオンにする。
 * series で `onUseQueryAsNew` を省略可能にすると、渡し忘れが型でもレビューでも拾えず
 * 「候補0件のときに何も出ない」形で静かに劣化する（docs/lessons.md で人物側が2回踏んだ穴）。
 */
export type EntityPickerModalProps = EntityPickerModalBaseProps &
  (
    | {
        kind: 'creator' | 'publisher';
        /** creator のときだけ渡す。役割セレクトを出す */
        creatorTypes?: readonly { id: string; name: string }[];
        role?: string;
        onRoleChange?: (role: string) => void;
      }
    | {
        kind: 'series';
        /**
         * 候補0件のとき「『◯◯』を新規シリーズとして使う」で呼ぶ。
         * ここで DB へは作らない — 作品の保存時に resolveSeries の find-or-create が拾う。
         * 途中離脱しても作品0件の孤児シリーズが残らないのが狙い。
         */
        onUseQueryAsNew: (name: string) => void;
      }
  );

export function EntityPickerModal(props: EntityPickerModalProps) {
  const { open, onOpenChange, kind, title, contentTypeId, contentTypes, excludeIds, layer } = props;
  const picker = useEntityPicker({ kind, open, contentTypeId, excludeIds });
  const { setQuery, clearSelection, backToList } = picker;

  // 年齢区分バッジの名前解決用。カードごとの find を避けて1回だけ Map を作る
  // （一覧ページの PeopleCollection と同じ形。ここで作らないとピッカーだけ種別バッジに劣化する）
  const { maturityRatings } = useMasterData();
  const maturityNameById = useMemo(
    () => new Map(maturityRatings.map((m) => [m.id, m.name])),
    [maturityRatings]
  );

  const boundaryLabel = useMemo(
    () => usageBoundaryLabel(contentTypeId, contentTypes),
    [contentTypeId, contentTypes]
  );

  // 閉じたら次に開くときの初期状態へ戻す（前回の選択・検索・作成画面を持ち越さない）。
  // 値が同じときは各 setter が bail out するので、閉じている間の再レンダーは増えない
  useEffect(() => {
    if (open) return;
    clearSelection();
    setQuery('');
    backToList();
  }, [open, clearSelection, setQuery, backToList]);

  // ブラウザの戻るでモーダルだけ閉じる（履歴を1段積んで popstate で拾う）

  // 確定まわり（single / multiple・役割の同送・作成直後・候補0件の導線）と、
  // 判別ユニオンの narrow はフックが持つ。ここは組み立てに専念する
  const {
    creatorTypes,
    role,
    onRoleChange,
    onUseQueryAsNew,
    isSingle,
    trimmedQuery,
    canAct,
    handleToggle,
    handleCommitAndClose,
    handleCommitAndContinue,
    handleClose,
    handleCreated,
    handleUseQueryAsNew
  } = useEntityPickerCommit(props, picker);

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      layer={layer}
      className='w-full sm:max-w-3xl max-h-[85vh] flex flex-col gap-3 p-4'
    >
      {picker.screen === 'create' && props.kind !== 'series' ? (
        <EntityPickerCreateForm
          kind={props.kind}
          initialName={picker.query}
          onBack={backToList}
          onCreated={handleCreated}
        />
      ) : (
        <>
          <EntityPickerHeader
            title={title}
            query={picker.query}
            onQueryChange={setQuery}
            viewMode={picker.viewMode}
            onViewModeChange={picker.setViewMode}
            role={role}
            onRoleChange={onRoleChange}
            creatorTypes={creatorTypes}
            resultCount={picker.items.length}
            onClose={handleClose}
          />
          {/* 選択リング（ring-2）はカードの外側に描かれるので、余白が無いと overflow で端が
              切れる。p-1 で逃がし、同量の負マージンで打ち消して周囲との間隔は据え置く */}
          <div data-testid='entity-picker-list' className='min-h-0 flex-1 overflow-y-auto -m-1 p-1'>
            {picker.viewMode === 'card' ? (
              <EntityPickerGrid
                kind={kind}
                entities={picker.cards}
                selectedIds={picker.selectedIds}
                onToggle={handleToggle}
                boundaryAfterId={picker.boundaryAfterId}
                boundaryLabel={boundaryLabel}
                maturityNameById={maturityNameById}
              />
            ) : (
              <EntityPickerCompactList
                kind={kind}
                items={picker.items}
                selectedIds={picker.selectedIds}
                onToggle={handleToggle}
                multiSelectable={!isSingle}
                boundaryLabel={boundaryLabel}
              />
            )}
            {canAct && (
              <EntityPickerEmptyAction
                query={trimmedQuery}
                onUseQueryAsNew={onUseQueryAsNew ? handleUseQueryAsNew : undefined}
                onCreate={picker.openCreate}
              />
            )}
          </div>
          {!isSingle && (
            <EntityPickerFooter
              selected={picker.selected}
              onRemove={picker.toggle}
              onCommitAndClose={handleCommitAndClose}
              onCommitAndContinue={handleCommitAndContinue}
            />
          )}
        </>
      )}
    </UnifiedModal>
  );
}
