import { ChoiceCardGroup } from '../../../common/ChoiceCardGroup';
import { SettingSwitchRow } from '../../../viewer/SettingSwitchRow';
import { SettingValueStepper } from '../../../contents/SettingValueStepper';
import type { ContentListWidget } from '../../../../types/dashboard';
import type { WidgetFieldsPropsFor } from './types';

// satisfies で widget の型に突き合わせておく。こうするとラジオが返し得る値は必ずこの候補の
// どれかになり、onChange 側の `as` が構造的に裏付けられる（types.ts の注記を参照）
const DISPLAY_OPTIONS = [
  { value: 'card', label: 'カード', description: 'サムネイルと作者・価格' },
  { value: 'tile', label: 'タイル', description: '正方形を敷き詰める' },
  { value: 'row', label: 'リスト', description: '1行1件' }
] satisfies { value: ContentListWidget['display']; label: string; description: string }[];

export function ContentListFields({ widget, onPatch }: WidgetFieldsPropsFor<ContentListWidget>) {
  // カード / リストは作品一覧の実体（ContentCard / ContentRow）をそのまま描く。これらは
  // タイトルもバッジも情報の一部として常に出す設計で出し分けの props を持たないため、
  // この2つのスイッチが効くのはタイル表示のときだけ。触っても何も起きない状態を見せないよう、
  // 効かない表示形式では理由を添えて無効化する（作品一覧の contentsView.tile.* と同じ扱い）
  const tileOnly = widget.display !== 'tile';
  return (
    <div className='space-y-4'>
      <ChoiceCardGroup
        label='表示形式'
        value={widget.display}
        onChange={(v) => onPatch({ display: v as ContentListWidget['display'] })}
        options={DISPLAY_OPTIONS}
      />
      <SettingValueStepper
        label='表示件数'
        value={widget.limit}
        min={1}
        max={100}
        onChange={(v) => onPatch({ limit: v })}
      />
      <SettingSwitchRow
        label='タイトルを表示'
        checked={widget.showTitle}
        onChange={(v) => onPatch({ showTitle: v })}
        disabled={tileOnly}
        disabledNote='タイル表示のときだけ効きます'
      />
      <SettingSwitchRow
        label='バッジを表示'
        description='種別・年齢区分のバッジ'
        checked={widget.showBadge}
        onChange={(v) => onPatch({ showBadge: v })}
        disabled={tileOnly}
        disabledNote='タイル表示のときだけ効きます'
      />
    </div>
  );
}
