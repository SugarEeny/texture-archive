import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { MERGE_KEEP_CURRENT_SUFFIX, MERGE_KIND_TEXT } from '@/utils/entityMerge';
import type { useEntityMergeDialog } from '@/hooks/useEntityMergeDialog';

interface Props extends Pick<
  ReturnType<typeof useEntityMergeDialog>,
  'kind' | 'showNameChoice' | 'keepName' | 'setKeepName' | 'selectedCandidate'
> {
  /** 統合ボタンを押した行（消える側）の名前。フックの `from` は返り値に含まれないため別で渡す */
  fromName: string;
}

/**
 * 「どちらの名前を正にするか」のラジオ2択。既定は残す相手（to）の名前。
 * 両者の名前が同じ（同名別人の統合）で `showNameChoice` が false のときは何も描画しない
 * （選んでも結果が変わらない選択肢を出さない）。
 */
export function MergeNameChoice({
  kind,
  fromName,
  showNameChoice,
  keepName,
  setKeepName,
  selectedCandidate
}: Props) {
  if (!showNameChoice || selectedCandidate === null) return null;

  const text = MERGE_KIND_TEXT[kind];

  return (
    <div>
      <label className='mb-2 block text-xs font-medium text-muted-foreground'>
        {text.nameRadioHeading}
      </label>
      <RadioGroup
        aria-label={text.nameRadioHeading}
        value={keepName}
        onValueChange={(v) => setKeepName(v === 'from' ? 'from' : 'to')}
        className='gap-2'
      >
        <label className='flex cursor-pointer items-center gap-2 text-sm'>
          <RadioGroupItem value='to' aria-label={selectedCandidate.name} />
          <span>
            {selectedCandidate.name}
            <span className='ml-1.5 text-xs text-muted-foreground'>
              {MERGE_KEEP_CURRENT_SUFFIX}
            </span>
          </span>
        </label>
        <label className='flex cursor-pointer items-center gap-2 text-sm'>
          <RadioGroupItem value='from' aria-label={fromName} />
          <span>
            {fromName}
            <span className='ml-1.5 text-xs text-muted-foreground'>{text.keepOtherSuffix}</span>
          </span>
        </label>
      </RadioGroup>
    </div>
  );
}
