import { useMemo } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogTitle } from '@/components/ui/dialog';
import type { KindChangeResponse } from '../../../server/routes/contents/kindChangeTypes';
import { useMasterData } from '../../contexts/useMasterData';
import { useChangeContentKind } from '../../hooks/contents/useChangeContentKind';
import { useContentKindChangeForm } from '../../hooks/contents/useContentKindChangeForm';
import type { ContentDetail } from '../../types/ui';
import { summarizeCurrentKind, type KindSitePlatform } from '../../utils/contentKindChange';
import { UnifiedModal } from '../UnifiedModal';
import { CurrentKindRow } from './CurrentKindRow';
import { KindDetachNotice } from './KindDetachNotice';
import { KindOwnerFields } from './KindOwnerFields';
import { KindPlanField } from './KindPlanField';
import { KindSegment } from './KindSegment';
import { KindSiteField } from './KindSiteField';

interface Props {
  detail: ContentDetail;
  onClose: () => void;
  onChanged: (result: KindChangeResponse) => void;
}

// PC = 中央のダイアログ / SP = 下端のシート（InboxFilterDrawerShell と同じく Content 自体を fixed にして
// UnifiedModal の中央寄せと余白を抜ける）
const PANEL_CLASS =
  'flex w-full flex-col max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[85dvh] max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0 sm:max-h-full sm:max-w-[520px]';

/** 開いている間だけマウントされる本体（フォーム状態はここで持つので、開くたびに未選択へ戻る） */
export function ChangeContentKindBody({ detail, onClose, onChanged }: Props) {
  const { platforms: masterPlatforms, contentTypes } = useMasterData();
  // マスタの id は文字列。送るのは数値の Platform.id
  const platforms = useMemo<KindSitePlatform[]>(
    () => masterPlatforms.map((p) => ({ id: Number(p.id), name: p.name, type: p.type })),
    [masterPlatforms]
  );
  const form = useContentKindChangeForm({ detail, platforms });
  const {
    submitting,
    error: serverError,
    canClose,
    submit
  } = useChangeContentKind({
    contentId: detail.id,
    onChanged
  });
  const { to } = form;
  const current = summarizeCurrentKind(detail).kind;

  const handleSubmit = () => {
    const body = form.attempt();
    if (body) submit(body);
  };
  const handleOpenChange = (open: boolean) => {
    if (!open && canClose) onClose();
  };

  return (
    <UnifiedModal
      open
      onOpenChange={handleOpenChange}
      closeOnBackdropClick={canClose}
      animation='fade'
      className={PANEL_CLASS}
    >
      <div className='flex items-start gap-2 px-4 pt-4 pb-3'>
        <div className='min-w-0 flex-1'>
          <DialogTitle className='text-base font-semibold'>作品の種類を変える</DialogTitle>
          <p className='truncate text-xs font-medium text-muted-foreground'>{detail.title}</p>
        </div>
        <Button
          type='button'
          variant='ghost'
          size='icon'
          aria-label='閉じる'
          disabled={!canClose}
          onClick={onClose}
        >
          <X className='size-4' />
        </Button>
      </div>

      <div className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4'>
        <CurrentKindRow detail={detail} />
        <div className='flex flex-col gap-2'>
          <span className='text-xs font-semibold leading-4'>変える先</span>
          <KindSegment value={to} current={current} onChange={form.setTo} />
        </div>
        {to && (
          <>
            <KindOwnerFields
              to={to}
              owner={form.owner}
              author={form.author}
              contentTypeId={detail.contentTypeId}
              contentTypes={contentTypes}
              error={form.error}
              carryNote={form.carryNote}
              publisherNote={form.publisherNote}
            />
            <KindSiteField
              to={to}
              status={form.site.status}
              currentName={form.site.currentName}
              platforms={platforms}
              platformId={form.platformId}
              onChange={form.setPlatformId}
              noSitesNote={form.siteNote}
              error={form.error}
            />
            {to === 'subscription' && (
              <KindPlanField
                authorId={form.planDisabled ? null : form.author.id}
                planId={form.planId}
                onChange={form.setPlanId}
              />
            )}
            {form.detached && <KindDetachNotice detached={form.detached} />}
          </>
        )}
        <p className='text-xs font-medium text-muted-foreground'>
          作品のファイルの置き場所は変わりません。
        </p>
        {serverError && (
          <p
            role='alert'
            className='rounded-lg border border-destructive px-3 py-2 text-sm text-destructive'
          >
            {serverError}
          </p>
        )}
      </div>

      <div className='flex justify-end gap-2 border-t border-border px-4 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
        <Button variant='outline' onClick={onClose} disabled={!canClose}>
          キャンセル
        </Button>
        <Button onClick={handleSubmit} disabled={!form.canSubmit || submitting}>
          {submitting ? '変更中…' : '種類を変える'}
        </Button>
      </div>
    </UnifiedModal>
  );
}
