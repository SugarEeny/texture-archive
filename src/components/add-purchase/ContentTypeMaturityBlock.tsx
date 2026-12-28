import { Info, RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { SelectItem } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ClearableSelect } from '@/components/common/ClearableSelect';
import type { MasterData } from '../../services/api';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { useContentTypeHint } from '../../contexts/ContentTypeHintContext';

interface FormApi {
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  maturityRatingId: string;
  setMaturityRatingId: (v: string) => void;
  formErrors: Record<string, string>;
  setFormErrors: (
    updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)
  ) => void;
}

interface Props {
  form: FormApi;
  masterData: Pick<MasterData, 'maturityRatings'>;
  compatibleContentTypes: { id: string; name: string }[];
  /** アップロード済みで保存レイアウトが確定しており、選べる作品形式が残っていないとき */
  contentTypeLocked?: boolean;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

export function ContentTypeMaturityBlock({
  form,
  masterData,
  compatibleContentTypes,
  contentTypeLocked,
  modifiedFields,
  onResetField
}: Props) {
  const mod = (f: string) => modifiedFields?.has(f);
  const reset = (f: string) => onResetField?.(f);
  const showHint = useContentTypeHint();
  const clearCategoryError = () => form.setFormErrors((prev) => ({ ...prev, category: '' }));

  return (
    <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
      <div className='space-y-1.5' id='field-category'>
        <div className='flex items-center gap-1.5'>
          <Label>
            作品形式 <span className='text-destructive'>*</span>
          </Label>
          {mod('contentTypeId') && (
            <button
              type='button'
              onClick={() => reset('contentTypeId')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <ClearableSelect
          value={form.contentTypeId || ''}
          onValueChange={(v) => {
            form.setContentTypeId(v);
            if (form.formErrors.category) clearCategoryError();
          }}
          onClear={() => {
            form.setContentTypeId('');
            clearCategoryError();
          }}
          placeholder='選択してください'
          triggerAriaLabel='作品形式'
          clearAriaLabel='作品形式をクリア'
          disabled={contentTypeLocked}
          triggerClassName={cn(
            'w-full',
            form.formErrors.category && 'border-destructive',
            mod('contentTypeId') && MODIFIED_INPUT
          )}
        >
          {compatibleContentTypes.map((ct) => (
            <SelectItem key={ct.id} value={ct.id}>
              {ct.name}
            </SelectItem>
          ))}
        </ClearableSelect>
        {contentTypeLocked && (
          <p className='text-xs text-muted-foreground'>アップロード済みのため変更できません</p>
        )}
        {form.formErrors.category && (
          <p className='text-xs text-destructive'>{form.formErrors.category}</p>
        )}
        {showHint && (
          <p className='flex items-start gap-1.5 text-xs text-muted-foreground'>
            <Info className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
            ファイルを入れると形式が決まります。記事は作品形式で「記事」を選びます
          </p>
        )}
      </div>

      <div className='space-y-1.5'>
        <div className='flex items-center gap-1.5'>
          <Label>レーティング</Label>
          {mod('maturityRatingId') && (
            <button
              type='button'
              onClick={() => reset('maturityRatingId')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <ClearableSelect
          value={form.maturityRatingId || ''}
          onValueChange={form.setMaturityRatingId}
          onClear={() => form.setMaturityRatingId('')}
          placeholder='選択してください'
          clearAriaLabel='レーティングをクリア'
          triggerClassName={cn('w-full', mod('maturityRatingId') && MODIFIED_INPUT)}
        >
          {masterData.maturityRatings.map((mr) => (
            <SelectItem key={mr.id} value={mr.id}>
              {mr.name}
            </SelectItem>
          ))}
        </ClearableSelect>
      </div>
    </div>
  );
}
