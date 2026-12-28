// サムネイルの2候補（拡張のサムネイル / 作品ファイル1枚目）を選ぶカード（承認済みキャンバス C-1）。
// 候補が2つなら shadcn の RadioGroup、1つなら選びようが無いので静的に1枚だけ出す。
// 判断（何が候補か・どちらが既定か）は U-C1 の `buildThumbnailCandidates` の担当で、
// ここは渡された候補をそのまま描くだけ（見た目のキャプションも呼び出し側が組んで渡す）。

import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { SquareThumb } from '../../common/SquareThumb';
import type {
  ThumbnailPickOption,
  ThumbnailSource
} from '../../../utils/collected/collectedFilesImport';

/** 1 候補の形は utils 側（`toThumbnailPickOptions` が組む）に 1 か所だけ置く */
export type ThumbnailPickCardOption = ThumbnailPickOption;

interface Props {
  /** 0〜2件。0件なら何も描かない */
  options: ThumbnailPickCardOption[];
  value: ThumbnailSource;
  onChange: (source: ThumbnailSource) => void;
}

const THUMB_CLASS = 'size-9 shrink-0 rounded-sm @3xl:size-10';

function PickCardBody({ option }: { option: ThumbnailPickCardOption }) {
  return (
    <>
      <SquareThumb src={option.url} alt={option.title} className={THUMB_CLASS} />
      <span className='min-w-0'>
        <span className='block truncate text-[11px] font-medium text-muted-foreground'>
          {option.title}
        </span>
        <span className='hidden truncate text-[11px] text-muted-foreground @3xl:block'>
          {option.caption}
        </span>
      </span>
    </>
  );
}

export function ThumbnailPickCard({ options, value, onChange }: Props) {
  if (options.length === 0) return null;

  // 選びようが無い1件は、選べるように見せない（RadioGroupItem を出さない）
  if (options.length === 1) {
    return (
      <div
        data-testid='thumbnail-pick-static'
        className='flex items-center gap-2.5 rounded-lg border border-border p-2'
      >
        <PickCardBody option={options[0]} />
      </div>
    );
  }

  return (
    <RadioGroup
      value={value}
      onValueChange={(next) => onChange(next as ThumbnailSource)}
      className='flex flex-col gap-2.5 @3xl:flex-row'
    >
      {options.map((option) => (
        <Label
          key={option.source}
          htmlFor={`thumbnail-pick-${option.source}`}
          className='flex flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-border p-2 font-normal transition-colors hover:bg-accent has-data-[state=checked]:border-transparent has-data-[state=checked]:bg-primary-soft has-data-[state=checked]:text-primary'
        >
          <PickCardBody option={option} />
          <RadioGroupItem
            id={`thumbnail-pick-${option.source}`}
            value={option.source}
            className='ml-auto shrink-0'
          />
        </Label>
      ))}
    </RadioGroup>
  );
}
