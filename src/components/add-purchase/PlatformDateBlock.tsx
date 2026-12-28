import { cn } from '@/lib/utils';
import type { MasterData } from '../../services/api';
import { ScoreField } from './ScoreField';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { releaseDateLabelOf } from '../../utils/releaseDateLabel';
import { DateTimeField } from './DateTimeField';
import { PlatformField } from './PlatformField';

interface FormApi {
  platformId: number | '';
  setPlatformId: (v: number | '') => void;
  releaseDate: string;
  setReleaseDate: (v: string) => void;
  score: number | null;
  setScore: (v: number | null) => void;
}

interface Props {
  form: FormApi;
  masterData: Pick<MasterData, 'platforms'>;
  platformTypeFilter?: 'purchase' | 'subscription' | 'social_media';
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

export function PlatformDateBlock({
  form,
  masterData,
  platformTypeFilter,
  modifiedFields,
  onResetField
}: Props) {
  const mod = (f: string) => modifiedFields?.has(f);
  const reset = (f: string) => onResetField?.(f);
  // 省略時（種別不明のページ）は中立語「リリース日」に倒す
  const releaseDateLabel = releaseDateLabelOf(platformTypeFilter);

  return (
    <>
      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <PlatformField
          value={form.platformId}
          onChange={form.setPlatformId}
          platforms={masterData.platforms}
          platformTypeFilter={platformTypeFilter}
          modified={mod('platformId')}
          onReset={() => reset('platformId')}
        />

        <DateTimeField
          id='releaseDate'
          label={releaseDateLabel}
          value={form.releaseDate}
          onChange={form.setReleaseDate}
          modified={mod('releaseDate')}
          onReset={() => reset('releaseDate')}
          inputClassName={cn(mod('releaseDate') && MODIFIED_INPUT)}
        />
      </div>

      <ScoreField
        score={form.score}
        onChange={form.setScore}
        isModified={mod('score')}
        onReset={onResetField ? () => reset('score') : undefined}
      />
    </>
  );
}
