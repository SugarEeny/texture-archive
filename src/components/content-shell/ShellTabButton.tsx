import { memo, useRef, useState } from 'react';
import { FileText, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isImeKeyEvent } from '@/utils/imeGuard';
import type { ShellTab } from '../../utils/shellTabs';
import { ShellTabMenu } from './ShellTabMenu';

export interface ShellTabHandlers {
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
  onLabelChange: (key: string, label: string) => void;
  onLabelReset: (key: string) => void;
  /** 削除予定のタブの取り消し。無ければ取り消しの小ボタンを出さない */
  onRestore?: (key: string) => void;
  /** 「本体にする」。無ければメニューに出さない（追加ページ等）。key のタブの promoteContentId が対象 */
  onPromote?: (key: string) => void;
}

interface Props extends ShellTabHandlers {
  tab: ShellTab;
  selected: boolean;
  /** 「本体にする」を選べない理由。あればメニューの項目を無効にして理由を出す */
  promoteDisabledReason?: string | null;
}

const SMALL_BUTTON =
  'flex size-5 shrink-0 items-center justify-center rounded-sm opacity-75 transition-colors hover:bg-accent hover:opacity-100';

/** ラベルのその場編集。Enter で確定・Esc で取り消し・変換確定の Enter は無視する */
function LabelInput({
  initial,
  placeholder,
  onCommit,
  onCancel
}: {
  initial: string;
  placeholder: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const doneRef = useRef(false);
  const finish = (fn: () => void) => {
    if (doneRef.current) return;
    doneRef.current = true;
    fn();
  };
  return (
    <input
      autoFocus
      aria-label='ラベル'
      className='min-w-20 max-w-25 border-b border-primary bg-transparent text-sm font-medium text-foreground outline-none'
      value={value}
      placeholder={placeholder}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(() => onCommit(value))}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !isImeKeyEvent(e)) {
          e.preventDefault();
          finish(() => onCommit(value));
        } else if (e.key === 'Escape') {
          finish(onCancel);
        }
      }}
    />
  );
}

/**
 * タブ 1 枚。tab ボタンと操作ボタン（「⋯」メニュー / リセット / 削除の取り消し）は兄弟で並べる（button の入れ子を作らない）。
 * ラベル編集・本体にする・削除は選択中のタブの「⋯」へ畳む（ShellTabMenu）。
 * ハンドラは key を受ける安定した関数で受け、打鍵で他のタブが再描画されないようにする
 */
export const ShellTabButton = memo(function ShellTabButton({
  tab,
  selected,
  promoteDisabledReason,
  onSelect,
  onRemove,
  onLabelChange,
  onLabelReset,
  onRestore,
  onPromote
}: Props) {
  const [editing, setEditing] = useState(false);
  const isNamed = tab.label !== tab.placeholder;
  const pending = tab.pendingRemoval;
  // 削除予定の差分は右が編集できてしまうので選ばせない。記事は読み取りのみの見え方になるので選べる
  const selectable = !pending || tab.type === 'article';

  return (
    <div
      role='presentation'
      data-tab-key={tab.key}
      className={cn(
        'flex h-9 shrink-0 items-center gap-1.5 rounded-lg pl-3 pr-2.5 text-sm font-medium transition-colors',
        selected
          ? 'bg-primary-soft text-primary'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        pending && 'text-muted-foreground'
      )}
    >
      {editing ? (
        <LabelInput
          initial={isNamed ? tab.label : ''}
          placeholder={tab.placeholder}
          onCommit={(v) => {
            setEditing(false);
            onLabelChange(tab.key, v);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <button
          type='button'
          role='tab'
          aria-selected={selected}
          aria-label={tab.label}
          disabled={!selectable}
          className='flex h-full min-w-0 items-center gap-1.5 outline-none disabled:cursor-default'
          onClick={() => onSelect(tab.key)}
        >
          {tab.type === 'article' && <FileText className='size-3.5 shrink-0' aria-hidden />}
          <span
            className={cn(
              'max-w-25 truncate',
              tab.modified && 'text-warning',
              pending && 'text-muted-foreground line-through'
            )}
          >
            {tab.label}
          </span>
          {tab.unsaved && !selected && (
            <span
              role='img'
              aria-label='未保存の変更'
              className='size-1.5 shrink-0 rounded-full bg-warning'
            />
          )}
        </button>
      )}
      {selected && !editing && (
        <ShellTabMenu
          canEditLabel={tab.labelEditable && !pending}
          canPromote={!pending && tab.promoteContentId !== null && !!onPromote}
          canRemove={tab.removable && !pending}
          promoteDisabledReason={promoteDisabledReason}
          onEditLabel={() => setEditing(true)}
          onPromote={() => onPromote?.(tab.key)}
          onRemove={() => onRemove(tab.key)}
        />
      )}
      {tab.modified && (
        <button
          type='button'
          aria-label='ラベルをリセット'
          title='ラベルをリセット'
          className={cn(SMALL_BUTTON, 'text-warning')}
          onClick={() => onLabelReset(tab.key)}
        >
          <Undo2 className='size-3' />
        </button>
      )}
      {pending && onRestore && (
        <button
          type='button'
          aria-label='削除を取り消す'
          title='削除を取り消す'
          className={SMALL_BUTTON}
          onClick={() => onRestore(tab.key)}
        >
          <Undo2 className='size-3' />
        </button>
      )}
    </div>
  );
});
