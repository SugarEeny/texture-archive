import { useId } from 'react';
import { CheckCard } from '@/components/common/CheckCard';
import { ChoiceCardGroup } from '@/components/common/ChoiceCardGroup';
import type { SourceCompareMode } from '@/types/folderImport';
import { SIZE_ONLY_RISK, SOURCE_COMPARE_OPTIONS } from '@/utils/folderImport/sourceCleanupView';
import { Eyebrow } from '../Eyebrow';
import { WarningNote } from '../WarningNote';

interface Props {
  value: SourceCompareMode;
  onChange: (value: SourceCompareMode) => void;
  disabled: boolean;
}

/** 消す前に、保存先とどう比べるか。中身を読まないときは、見落とすものを添える */
export function CleanupCompareField({ value, onChange, disabled }: Props) {
  const sameId = useId();
  const isFull = value === 'full';
  return (
    <div className='flex flex-col gap-2'>
      <Eyebrow>消す前の確かめ方</Eyebrow>
      <ChoiceCardGroup
        value={isFull ? 'full' : 'size'}
        onChange={(next) => onChange(next as SourceCompareMode)}
        options={SOURCE_COMPARE_OPTIONS}
        disabled={disabled}
      />
      {!isFull && (
        <>
          <CheckCard
            id={sameId}
            label='「同じ中身」で取り込まなかったファイルは、中身を全部比べる'
            note='保存先へコピーしていないファイルなので、外すと、途中だけが違う別のファイルを失うことがあります'
            checked={value === 'size'}
            onCheckedChange={(checked) => onChange(checked ? 'size' : 'size-all')}
            disabled={disabled}
          />
          <WarningNote>{SIZE_ONLY_RISK}</WarningNote>
        </>
      )}
    </div>
  );
}
