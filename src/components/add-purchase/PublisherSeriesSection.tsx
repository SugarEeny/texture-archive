import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { MasterData } from '../../services/api';
import type { PurchaseOwnerInitial } from '../../utils/purchaseOwner';
import type { useAddPurchaseForm } from '../../hooks/useAddPurchaseForm';
import { SectionHeading } from './SectionHeading';
import { PurchaseOwnerField } from './PurchaseOwnerField';
import { SeriesSelectField } from '../common/SeriesSelectField';
import { MODIFIED_INPUT } from '../common/modifiedStyles';

type FormApi = Pick<
  ReturnType<typeof useAddPurchaseForm>,
  | 'contentTypeId'
  | 'purchaseOwner'
  | 'setPurchaseOwnerKind'
  | 'setPublisherName'
  | 'selectPublisher'
  | 'setPurchaseAuthorName'
  | 'selectPurchaseAuthor'
  | 'seriesName'
  | 'setSeriesName'
  | 'volNumber'
  | 'setVolNumber'
  | 'formErrors'
  | 'setFormErrors'
>;

interface Props {
  form: FormApi;
  masterData: MasterData;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
  /** 編集画面: 保存済みの持ち主（「元: …」の表示用） */
  ownerInitial?: PurchaseOwnerInitial;
}

export function PublisherSeriesSection({
  form,
  masterData,
  modifiedFields,
  onResetField,
  ownerInitial
}: Props) {
  const clearPublisherError = () => form.setFormErrors((prev) => ({ ...prev, publisher: '' }));
  const owner = {
    value: form.purchaseOwner,
    setKind: form.setPurchaseOwnerKind,
    setPublisherName: form.setPublisherName,
    selectPublisher: form.selectPublisher,
    setPurchaseAuthorName: form.setPurchaseAuthorName,
    selectPurchaseAuthor: form.selectPurchaseAuthor
  };

  const mod = (field: string) => modifiedFields?.has(field);
  const reset = (field: string) => onResetField?.(field);

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading>パブリッシャー・シリーズ</SectionHeading>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <PurchaseOwnerField
          owner={owner}
          contentTypeId={form.contentTypeId}
          contentTypes={masterData.contentTypes}
          error={form.formErrors.publisher}
          onEdit={() => form.formErrors.publisher && clearPublisherError()}
          modified={mod('purchaseOwner')}
          onReset={() => reset('purchaseOwner')}
          initial={ownerInitial}
        />

        <SeriesSelectField
          id='seriesName'
          value={form.seriesName}
          onChange={form.setSeriesName}
          contentTypeId={form.contentTypeId}
          contentTypes={masterData.contentTypes}
          modifiedFields={modifiedFields}
          onResetField={onResetField}
        />
      </div>

      <div className='w-40 space-y-1.5'>
        <div className='flex items-center gap-1.5'>
          <Label htmlFor='volNumber'>巻数</Label>
          {mod('volNumber') && (
            <button
              type='button'
              aria-label='巻数を元に戻す'
              onClick={() => reset('volNumber')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <Input
          id='volNumber'
          type='number'
          min='0'
          step='0.5'
          value={form.volNumber}
          onChange={(e) => form.setVolNumber(e.target.value)}
          placeholder='例: 1, 1.5'
          className={cn(mod('volNumber') && MODIFIED_INPUT)}
        />
      </div>
    </div>
  );
}
