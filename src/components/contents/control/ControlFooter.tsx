import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { useActiveCustomView } from '../../../hooks/useActiveCustomView';
import { useContentsListScope } from '../../../hooks/useContentsListScope';
import { useCustomViews } from '../../../hooks/useCustomViews';
import { useFilterState, FILTER_PARAM_KEYS } from '../../../hooks/useFilterState';
import { useSortState } from '../../../hooks/useSortState';
import { pickViewQuery } from '../../../utils/customViewQuery';
import { getContentsView, setContentsViewSource } from '../../../utils/contentsViewStore';
import { isImeKeyEvent } from '../../../utils/imeGuard';

const ROW_CLASS = 'flex shrink-0 items-center gap-2 border-t border-border px-4 pt-2';

/**
 * 統合ドロワーの下端。カスタムビューの保存・更新・破棄をここ 1 か所に集める。
 *
 * 出す内容は状態で切り替わる:
 * - ビュー未選択 + 条件あり → [ビューとして保存]（押すと同じ行が名前入力に変わる）
 * - ビュー選択中 + 未保存   → 「未保存の変更」 [戻す] [更新]
 * - それ以外                → 何も出さない（行ごと消す）
 *
 * 名前入力をモーダルにせずインラインにしているのは、このドロワーが非モーダル（オーバーレイも
 * フォーカストラップも持たない）だから。上にモーダルを重ねると、モーダルへのクリックが
 * ドロワーの「外側クリックで閉じる」に当たって土台ごと消える。入力を内側に置けばその衝突が起きない。
 */
export function ControlFooter() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeView, isDirty } = useActiveCustomView();
  const { createView, updateView } = useCustomViews();
  const { activeFilterCount } = useFilterState();
  const { sortCount } = useSortState();
  const [draftName, setDraftName] = useState<string | null>(null);

  // ゴミ箱ではカスタムビューを扱わない。サイドバーのビュー項目は /contents? へ遷移し、
  // withOriginContext も /contents 以外では no-op なので、保存できても開き直せないため
  const scope = useContentsListScope();

  const hasConditions = activeFilterCount > 0 || sortCount > 0;

  const handleCreate = () => {
    const name = draftName?.trim();
    if (!name) return;
    const created = createView(name, pickViewQuery(searchParams), getContentsView());
    setDraftName(null);
    // 現在の URL に view を足すだけにする（検索語やバナーはユーザーが今見ているものなので消さない）
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('view', created.id);
        return next;
      },
      { replace: true }
    );
  };

  const handleUpdate = () => {
    if (!activeView) return;
    updateView(activeView.id, { query: pickViewQuery(searchParams), view: getContentsView() });
  };

  const handleRevert = () => {
    if (!activeView) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        [...FILTER_PARAM_KEYS, 'sort'].forEach((key) => next.delete(key));
        new URLSearchParams(pickViewQuery(new URLSearchParams(activeView.query))).forEach(
          (value, key) => next.set(key, value)
        );
        return next;
      },
      { replace: true }
    );
    setContentsViewSource({ kind: 'view', value: activeView.view });
  };

  if (scope === 'trash') return null;

  if (activeView) {
    if (!isDirty) return null;
    return (
      <div className={ROW_CLASS}>
        <span className='flex-1 truncate text-xs text-muted-foreground'>未保存の変更</span>
        <Button type='button' variant='ghost' size='sm' className='text-xs' onClick={handleRevert}>
          戻す
        </Button>
        <Button type='button' size='sm' className='text-xs' onClick={handleUpdate}>
          更新
        </Button>
      </div>
    );
  }

  if (!hasConditions) return null;

  if (draftName === null) {
    return (
      <div className={`${ROW_CLASS} justify-end`}>
        <Button
          type='button'
          variant='secondary'
          size='sm'
          className='text-xs'
          onClick={() => setDraftName('')}
        >
          ビューとして保存
        </Button>
      </div>
    );
  }

  return (
    <div className={ROW_CLASS}>
      <Input
        aria-label='ビュー名'
        value={draftName}
        autoFocus
        className='h-8 flex-1 text-sm'
        placeholder='ビュー名'
        onChange={(e) => setDraftName(e.target.value)}
        onKeyDown={(e) => {
          if (isImeKeyEvent(e)) return;
          if (e.key === 'Enter') handleCreate();
          // Esc はドロワーごと閉じる操作なので、入力中は名前付けの取り消しだけに留める
          if (e.key === 'Escape') {
            e.stopPropagation();
            setDraftName(null);
          }
        }}
      />
      <Button
        type='button'
        variant='ghost'
        size='sm'
        className='text-xs'
        onClick={() => setDraftName(null)}
      >
        やめる
      </Button>
      <Button
        type='button'
        size='sm'
        className='text-xs'
        disabled={!draftName.trim()}
        onClick={handleCreate}
      >
        保存
      </Button>
    </div>
  );
}
