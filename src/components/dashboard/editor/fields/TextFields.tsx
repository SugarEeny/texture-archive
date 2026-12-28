import { Label } from '../../../ui/label';
import { ChoiceCardGroup } from '../../../common/ChoiceCardGroup';
import type { TextWidget } from '../../../../types/dashboard';
import type { WidgetFieldsPropsFor } from './types';

/**
 * テキストウィジェットの設定。ContentListFields と同じ形（値と onPatch しか知らない）。
 *
 * 選択肢のラベルは**互いに部分一致しない語**にしてある（「大」と「特大」は完全一致で引ける）。
 * 3つのラジオが同じパネルに並ぶため、似た語だと利用者もテストも取り違える。
 */

/** 選択肢の値をウィジェットの型へ突き合わせる型。onChange 側の `as` の裏付けになる */
type Options<K extends keyof TextWidget> = { value: TextWidget[K]; label: string }[];

const SIZE_OPTIONS = [
  { value: 'sm', label: '小' },
  { value: 'md', label: '中' },
  { value: 'lg', label: '大' },
  { value: 'xl', label: '特大' }
] satisfies Options<'size'>;

const ALIGN_OPTIONS = [
  { value: 'left', label: '左寄せ' },
  { value: 'center', label: '中央' },
  { value: 'right', label: '右寄せ' }
] satisfies Options<'align'>;

const WEIGHT_OPTIONS = [
  { value: 'normal', label: '標準' },
  { value: 'medium', label: '中太' },
  { value: 'bold', label: '太字' }
] satisfies Options<'weight'>;

/** zod 側 textWidgetSchema の上限。ここで止めておけば保存時に 400 で驚かない */
const TEXT_MAX = 2000;

export function TextFields({ widget, onPatch }: WidgetFieldsPropsFor<TextWidget>) {
  return (
    <div className='space-y-4'>
      <div className='space-y-2'>
        <Label htmlFor='dashboard-text-body'>本文</Label>
        {/* 改行をそのまま飾れるのがこのウィジェットの要点なので入力欄も複数行にする */}
        <textarea
          id='dashboard-text-body'
          value={widget.text}
          maxLength={TEXT_MAX}
          rows={4}
          placeholder='見出しやメモを入力'
          onChange={(e) => onPatch({ text: e.target.value })}
          className='w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30'
        />
      </div>
      <ChoiceCardGroup
        label='サイズ'
        value={widget.size}
        onChange={(v) => onPatch({ size: v as TextWidget['size'] })}
        options={SIZE_OPTIONS}
      />
      <ChoiceCardGroup
        label='揃え'
        value={widget.align}
        onChange={(v) => onPatch({ align: v as TextWidget['align'] })}
        options={ALIGN_OPTIONS}
      />
      <ChoiceCardGroup
        label='太さ'
        value={widget.weight}
        onChange={(v) => onPatch({ weight: v as TextWidget['weight'] })}
        options={WEIGHT_OPTIONS}
      />
    </div>
  );
}
