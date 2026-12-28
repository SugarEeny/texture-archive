import {
  ADOPT_CHOICE_LABEL,
  adoptChoicesFor,
  formatDiffValue,
  splitDiffFields
} from '@/utils/duplicatePlan';
import { DuplicateChoiceGroup } from './DuplicateChoiceGroup';
import type {
  DuplicateAdoptChoice,
  DuplicateAdoption,
  DuplicateMergeDiffField
} from '@/types/duplicates';

interface Props {
  diff: readonly DuplicateMergeDiffField[];
  adopt: DuplicateAdoption;
  disabled: boolean;
  onChoose: (key: string, choice: DuplicateAdoptChoice) => void;
}

/**
 * 統合時の項目ごとの採用。**消える側にしか無い情報を黙って捨てない**ための画面。
 *
 * 値が同じ項目は折りたたむ（差分だけ見せる）。タグとクリエイターは集合なので
 * `両方`（union）も選べる。指定しない項目は残す側の値がそのまま残る。
 */
export function DuplicateMergeDiffList({ diff, adopt, disabled, onChoose }: Props) {
  const { changed, unchanged } = splitDiffFields(diff);

  return (
    <div className='space-y-2' data-testid='duplicate-merge-diff'>
      {changed.length === 0 ? (
        <p className='text-xs text-muted-foreground'>差分のある項目はありません。</p>
      ) : (
        changed.map((field) => (
          <div key={field.key} className='rounded-lg border border-border bg-muted p-2'>
            <p className='text-sm font-medium'>{field.label}</p>
            <div className='mt-1 grid grid-cols-2 gap-2 text-xs'>
              <div className='min-w-0'>
                <p className='text-muted-foreground'>残す側</p>
                <p className='break-words line-clamp-6'>
                  {formatDiffValue(field.keepValue, field.key)}
                </p>
              </div>
              <div className='min-w-0'>
                <p className='text-muted-foreground'>消える側</p>
                <p className='break-words line-clamp-6'>
                  {formatDiffValue(field.dropValue, field.key)}
                </p>
              </div>
            </div>
            <div className='mt-2'>
              <DuplicateChoiceGroup
                label={`${field.label} の採用`}
                value={adopt[field.key] ?? 'keep'}
                choices={adoptChoicesFor(field.key).map((value) => ({
                  value,
                  label: ADOPT_CHOICE_LABEL[value]
                }))}
                disabled={disabled}
                onChange={(choice) => onChoose(field.key, choice)}
              />
            </div>
          </div>
        ))
      )}

      {unchanged.length > 0 && (
        <details className='rounded-lg border border-border bg-muted p-2'>
          <summary className='cursor-pointer text-xs text-muted-foreground'>
            差分の無い項目 {unchanged.length} 件
          </summary>
          <ul className='mt-2 space-y-1 text-xs text-muted-foreground'>
            {unchanged.map((field) => (
              <li key={field.key}>
                {field.label}: {formatDiffValue(field.keepValue, field.key)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
