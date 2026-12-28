import { ChoiceCardGroup } from '../../common/ChoiceCardGroup';
import { ContentsViewFields } from '../ContentsViewFields';
import { useContentsViewValue } from '../../../hooks/useContentsViewValue';
import { updateContentsView } from '../../../utils/contentsViewStore';
import type { ContentsViewSettings } from '../../../types/contentsView';

type ViewMode = ContentsViewSettings['viewMode'];

const selectViewMode = (v: ContentsViewSettings) => v.viewMode;

const VIEW_MODE_OPTIONS: { value: ViewMode; label: string; description: string }[] = [
  {
    value: 'card',
    label: 'カード',
    description: 'サムネイルが大きく、進捗バーやバリアント切替も出る'
  },
  { value: 'list', label: 'リスト', description: '1行1件。情報を横に並べる' },
  { value: 'compact', label: 'コンパクト', description: '1行1件で高さを詰める' },
  { value: 'tile', label: 'タイル', description: '1:1 のサムネイルを敷き詰める' }
];

/**
 * 表示タブの中身。
 *
 * 表示形式はもともとタブ（`Tabs`）のセグメントだったが、ドロワー全体がタブ切替になったため
 * 入れ子のタブは意味が取りにくい。同じタブ内の他の設定（サムネイルの表示方法・サイズの決め方・
 * タイルの角丸）が既に `ChoiceCardGroup` なので、ラジオに揃えて見た目も操作も一貫させる。
 */
export function ControlViewSection() {
  const viewMode = useContentsViewValue(selectViewMode);

  return (
    <div className='space-y-4 text-sm'>
      <ChoiceCardGroup
        label='表示形式'
        value={viewMode}
        onChange={(v) => updateContentsView({ viewMode: v as ViewMode })}
        options={VIEW_MODE_OPTIONS}
      />
      <ContentsViewFields />
    </div>
  );
}
