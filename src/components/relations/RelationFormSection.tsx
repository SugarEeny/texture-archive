import { useState } from 'react';
import { ArrowLeftRight, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SectionHeading } from '../add-purchase/SectionHeading';
import { RelationRow } from './RelationRow';
import { RelationDialog, type RelationDialogMode, type RelationSubmission } from './RelationDialog';
import { duplicateRelationReason, type RelationDraft } from '../../hooks/relations/relationDrafts';
import type { RelationDraftsApi } from '../../hooks/relations/useRelationDrafts';

interface Props {
  drafts: RelationDraftsApi;
  /** 開いている作品の家族（追加画面では空） */
  selfIds: readonly number[];
  /** 編集画面: 保存済みの状態へ戻す操作を出す */
  revertible?: boolean;
  /** バリアントを開いて編集している */
  attachesToMain?: boolean;
}

/** ダイアログの対象。閉じる演出中も中身が変わらないよう、開閉と分けて持つ */
interface Target {
  open: boolean;
  mode: RelationDialogMode;
  key: string | null;
}

interface RowActionsProps {
  draft: RelationDraft;
  onOpen: (mode: RelationDialogMode, key: string) => void;
  onRemove: (key: string) => void;
}

function RowActions({ draft, onOpen, onRemove }: RowActionsProps) {
  const { key, value } = draft;
  const title = value.work ? value.work.title : value.external.title;
  const open = (type: 'edit' | 'replace') => () => onOpen({ type, relation: value }, key);
  return (
    <>
      {value.external && (
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          aria-label={`「${title}」を登録済みの作品に置き換える`}
          title='登録済みの作品に置き換える'
          onClick={open('replace')}
        >
          <ArrowLeftRight />
        </Button>
      )}
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label={`「${title}」の関連付けを編集`}
        onClick={open('edit')}
      >
        <Pencil />
      </Button>
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label={`「${title}」の関連付けを解除`}
        onClick={() => onRemove(key)}
      >
        <X />
      </Button>
    </>
  );
}

/** 追加 / 編集フォームの「関連付け」欄。ここでは保存せず、下書きに積む */
export function RelationFormSection({ drafts, selfIds, revertible, attachesToMain }: Props) {
  const [target, setTarget] = useState<Target>({ open: false, mode: { type: 'add' }, key: null });
  const modified = !!revertible && drafts.changes !== undefined;
  const openDialog = (mode: RelationDialogMode, key: string | null) =>
    setTarget({ open: true, mode, key });

  const handleSubmit = ({ value }: RelationSubmission) => {
    const others = drafts.items.filter((d) => d.key !== target.key);
    // 投げるとダイアログが閉じずに理由を出す
    const reason = duplicateRelationReason(value, others);
    if (reason) throw new Error(reason);
    if (target.key === null) drafts.add(value);
    else drafts.update(target.key, value);
  };

  return (
    <div className='py-5'>
      {/* 見出しの「元に戻す」は読み上げ名を持たないので、ここでは自前のボタンを添える */}
      <div className='mb-4 flex items-center gap-1.5 [&>div]:mb-0'>
        <SectionHeading isModified={modified}>関連付け</SectionHeading>
        {modified && (
          <button
            type='button'
            aria-label='関連付けを元に戻す'
            onClick={drafts.revert}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      {attachesToMain && (
        <p className='mb-2 text-xs text-muted-foreground'>関連付けは本体の作品に付きます</p>
      )}
      {drafts.items.length > 0 && (
        <ul className='mb-3 divide-y divide-border border-y border-border'>
          {drafts.items.map((draft) => (
            <li key={draft.key}>
              <RelationRow
                relation={draft.value}
                variant='compact'
                actions={<RowActions draft={draft} onOpen={openDialog} onRemove={drafts.remove} />}
              />
            </li>
          ))}
        </ul>
      )}
      <div className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => openDialog({ type: 'add' }, null)}
        >
          <Plus />
          関連付けを追加
        </Button>
        <p className='text-xs text-muted-foreground'>作品を保存するときに、まとめて結びます</p>
      </div>
      <RelationDialog
        open={target.open}
        onOpenChange={(open) => setTarget((prev) => ({ ...prev, open }))}
        mode={target.mode}
        selfIds={selfIds}
        relatedIds={drafts.items.flatMap((d) => (d.value.work ? [d.value.work.id] : []))}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
