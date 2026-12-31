import { useMemo } from 'react';
import { ClearableSelect } from '@/components/common/ClearableSelect';
import { ChoiceCardGroup } from '@/components/common/ChoiceCardGroup';
import { SelectItem } from '@/components/ui/select';
import { useMasterData } from '@/contexts/useMasterData';
import { cn } from '@/lib/utils';
import type { FolderImportRoute, ImportUnitKind } from '@/types/folderImport';
import {
  COMPARE_MODE_OPTIONS,
  IMPORT_ROUTE_LABELS,
  IMPORT_UNIT_OPTIONS,
  type ImportScanDraft
} from '@/utils/folderImport/importScanSettings';
import { ChoiceChips } from '../ChoiceChips';
import { Eyebrow } from '../Eyebrow';
import { WarningNote } from '../WarningNote';
import { ImportRatingField } from './ImportRatingField';

const ROUTE_OPTIONS = (Object.keys(IMPORT_ROUTE_LABELS) as FolderImportRoute[]).map((value) => ({
  value,
  label: IMPORT_ROUTE_LABELS[value]
}));

interface Props {
  draft: ImportScanDraft;
  onChange: (patch: Partial<ImportScanDraft>) => void;
  disabled: boolean;
}

/** 走査の設定の入力欄。フォルダの中のすべての作品に、同じ設定を使う */
export function ImportScanForm({ draft, onChange, disabled }: Props) {
  const { contentTypes, platforms } = useMasterData();
  const isPlatformUnset = draft.platformId === null;
  const typeOptions = useMemo(
    () =>
      contentTypes
        // 記事は本文を持つ作品なので、ファイルからは作れない
        .filter(({ id }) => id !== 'article')
        .map(({ id, name }) => ({ value: id, label: name })),
    [contentTypes]
  );
  // 入手経路はプラットフォームの種類で決まることがほとんどなので合わせる（違うときは後から変えられる）
  const choosePlatform = (value: string) => {
    const route = platforms.find(({ id }) => id === value)?.type ?? draft.route;
    onChange({ platformId: Number(value), route });
  };
  return (
    <div className='flex flex-col gap-6'>
      <ChoiceChips
        label='作品形式'
        value={draft.contentTypeId}
        options={typeOptions}
        onChange={(contentTypeId) => onChange({ contentTypeId })}
        disabled={disabled}
      />
      <div className='flex flex-col gap-2'>
        <div className='flex flex-wrap gap-x-8 gap-y-6'>
          <ChoiceChips
            label='入手経路'
            value={draft.route}
            options={ROUTE_OPTIONS}
            onChange={(route) => onChange({ route })}
            disabled={disabled}
          />
          <div className='flex w-60 flex-col gap-2 max-sm:w-full'>
            <Eyebrow>プラットフォーム（ID の照合用）</Eyebrow>
            <ClearableSelect
              value={draft.platformId === null ? '' : String(draft.platformId)}
              onValueChange={choosePlatform}
              onClear={() => onChange({ platformId: null })}
              placeholder='選ばない'
              triggerClassName={cn('w-full', isPlatformUnset && 'border-warning')}
              triggerAriaLabel='プラットフォーム'
              clearAriaLabel='プラットフォームをクリア'
              disabled={disabled}
            >
              {platforms.map(({ id, name }) => (
                <SelectItem key={id} value={String(id)}>
                  {name}
                </SelectItem>
              ))}
            </ClearableSelect>
          </div>
        </div>
        {isPlatformUnset && (
          <WarningNote>
            プラットフォームを選ばないと、ID が同じでも一致しません（題名だけで照合します）
          </WarningNote>
        )}
      </div>
      <div className='flex flex-col gap-2'>
        <Eyebrow>1 作品とみなす単位</Eyebrow>
        <ChoiceCardGroup
          value={draft.unit}
          onChange={(unit) => onChange({ unit: unit as ImportUnitKind })}
          options={IMPORT_UNIT_OPTIONS}
          disabled={disabled}
        />
      </div>
      <div className='flex flex-col gap-2'>
        <Eyebrow>同じファイルの見分け方</Eyebrow>
        <ChoiceCardGroup
          value={draft.compareMode}
          onChange={(mode) => onChange({ compareMode: mode as ImportScanDraft['compareMode'] })}
          options={COMPARE_MODE_OPTIONS}
          disabled={disabled}
        />
      </div>
      <ImportRatingField
        value={draft.fallbackRatingId}
        onChange={(fallbackRatingId) => onChange({ fallbackRatingId })}
        disabled={disabled}
      />
    </div>
  );
}
