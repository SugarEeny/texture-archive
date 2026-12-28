import type { FilterState } from '../../types/contentsFilter';

type ProgressValue = FilterState['progress'][number];

export const PROGRESS_LABEL = '消化';

export const PROGRESS_OPTIONS: readonly { value: ProgressValue; label: string }[] = [
  { value: 'none', label: '未消化' },
  { value: 'partial', label: '途中' },
  { value: 'completed', label: '消化済み' }
];
