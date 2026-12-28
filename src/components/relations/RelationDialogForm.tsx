import { useId, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RelationRoleChips } from './RelationRoleChips';
import { RelationPartnerSection } from './RelationPartnerSection';
import type { RelationExclusions } from './RelationCandidateList';
import { useRelationForm } from '../../hooks/relations/useRelationForm';
import type { useRelationSubmit } from '../../hooks/relations/useRelationSubmit';
import { RELATION_NOTE_MAX, type RelationDialogMode } from '../../hooks/relations/relationForm';
import { relationReverseSentence, relationSentence } from '../../utils/contentRelationDisplay';
import { isImeKeyEvent } from '../../utils/imeGuard';

const HEADINGS: Record<RelationDialogMode['type'], { title: string; action: string }> = {
  add: { title: '関連付けを追加', action: '追加' },
  edit: { title: '関連付けを編集', action: '保存' },
  replace: { title: '登録済みの作品に置き換える', action: '置き換える' }
};

interface Props {
  mode: RelationDialogMode;
  exclusions: RelationExclusions;
  /** 保存の実行と状態。閉じた後の失敗も扱うので、持ち主はダイアログ側 */
  saving: ReturnType<typeof useRelationSubmit>;
  onClose: () => void;
}

/** ダイアログの中身。開いている間だけマウントされるので、開き直すと入力は初期状態に戻る */
export function RelationDialogForm({ mode, exclusions, saving, onClose }: Props) {
  const noteId = useId();
  const form = useRelationForm(mode);
  const { submit, submitting, error } = saving;
  const { values, set, partnerTitle, partnerHasPage, submission } = form;
  const { title, action } = HEADINGS[mode.type];
  const reverse = relationReverseSentence(values.role, partnerHasPage);

  // <form> にすると中の検索ボタンや変換確定の Enter で送ってしまうので、Enter はここで扱う
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || isImeKeyEvent(e)) return;
    e.preventDefault();
    void submit(submission);
  };

  return (
    <>
      <DialogHeader className='flex-row items-center justify-between'>
        <DialogTitle className='text-base'>{title}</DialogTitle>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='閉じる'
          disabled={submitting}
          onClick={onClose}
        >
          <X />
        </Button>
      </DialogHeader>
      <div className='-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1'>
        <RelationRoleChips value={values.role} onChange={(role) => set('role', role)} />
        <RelationPartnerSection
          mode={mode}
          form={form}
          exclusions={exclusions}
          onKeyDown={handleKeyDown}
        />
        <div className='space-y-1.5'>
          <Label htmlFor={noteId} className='text-xs font-bold'>
            メモ（任意）
          </Label>
          <Input
            id={noteId}
            value={values.note}
            maxLength={RELATION_NOTE_MAX}
            onChange={(e) => set('note', e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>
        {/* 相手が決まる前から枠を出しておく。後から現れるとダイアログがずれ、次のクリックが外れる */}
        <div className='min-h-15 rounded-xl bg-muted p-3 break-words'>
          {partnerTitle ? (
            <>
              <p className='text-sm font-bold'>{relationSentence(values.role, partnerTitle)}</p>
              {reverse && <p className='text-xs'>{reverse}</p>}
            </>
          ) : (
            <p className='text-xs text-muted-foreground'>相手を決めると、ここに向きが出ます</p>
          )}
        </div>
      </div>
      {error && (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      )}
      <DialogFooter className='flex-row justify-end'>
        <Button variant='outline' disabled={submitting} onClick={onClose}>
          キャンセル
        </Button>
        <Button disabled={!submission || submitting} onClick={() => void submit(submission)}>
          {action}
        </Button>
      </DialogFooter>
    </>
  );
}
