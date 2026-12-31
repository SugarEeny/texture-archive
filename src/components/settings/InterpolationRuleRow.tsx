import { useId } from 'react';
import { ChevronUp, ChevronDown, Trash2 } from 'lucide-react';
import { Badge } from '../ui/badge';
import { RadioGroup, RadioGroupItem } from '../ui/radio-group';
import { INTERPOLATION_OPTIONS } from '../viewer/viewerSettingsOptions';
import { useTagLabel } from '../../hooks/useTagLabel';
import type { ImageInterpolation, ImageInterpolationRule } from '../../types/viewer';
import type { TagSuggestion } from '../../services/api';

interface Props {
  rule: ImageInterpolationRule;
  index: number;
  total: number;
  /** タグマスタ側の実体。マスタから引けなかった場合は undefined */
  tag: TagSuggestion | undefined;
  /** タグマスタの取得が完了しているか（TagDataContext.isLoaded） */
  tagsLoaded: boolean;
  onChange: (rule: ImageInterpolationRule) => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

/**
 * 補間ルール1件分の行。並び順 = 優先順位なので ↑↓ で並べ替えられる。
 *
 * **React.memo は付けない**。親は行ごとに `onDelete={() => handleDelete(i)}` のような
 * インライン関数を配るため、props の浅い比較が毎回失敗して memo が一度も効かない
 * （比較コストだけが増える）。効かせるには index 渡し + ref/useEffectEvent で
 * 親と `updateImageCommon` の両方の参照を安定させる必要があるが、
 * 親の再レンダーは「ルール編集 / ダイアログ開閉 / タグマスタ読み込み完了」の3つだけで、
 * 前2つはどのみち全行の再描画が要る。上限50行の素の DOM なので割に合わない。
 * 写経元の `CompletionListRowEditor` も memo を持たない。
 * 数百件規模になったらここを見直す。
 */
export function InterpolationRuleRow({
  rule,
  index,
  total,
  tag,
  tagsLoaded,
  onChange,
  onDelete,
  onMoveUp,
  onMoveDown
}: Props) {
  const groupId = useId();
  const tagLabel = useTagLabel();
  // 取得前は「引けない」だけで「消えた」とは限らないので、判定は isLoaded を待つ
  // （allTags.length では 0 件の DB を削除済みと誤判定する）
  const isMissing = tagsLoaded && tag === undefined;
  const label = tag ? tagLabel(tag) : rule.tagTitle;

  const handleInterpolationChange = (v: string) =>
    onChange({ ...rule, interpolation: v as ImageInterpolation });

  return (
    <div className='flex items-center gap-3 rounded-lg border border-border bg-card p-3'>
      {/* 並び替えボタン（上ほど優先） */}
      <div className='flex shrink-0 flex-col gap-0.5'>
        <button
          type='button'
          onClick={onMoveUp}
          disabled={index === 0}
          aria-label='上に移動'
          className='rounded-sm p-0.5 hover:bg-muted disabled:opacity-30'
        >
          <ChevronUp className='size-4' />
        </button>
        <button
          type='button'
          onClick={onMoveDown}
          disabled={index === total - 1}
          aria-label='下に移動'
          className='rounded-sm p-0.5 hover:bg-muted disabled:opacity-30'
        >
          <ChevronDown className='size-4' />
        </button>
      </div>

      <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
        <span className='truncate text-sm font-medium'>{label}</span>
        {isMissing && (
          <Badge variant='outline' className='border-border text-muted-foreground'>
            削除済み
          </Badge>
        )}
      </div>

      <RadioGroup
        aria-label={`${label} の補間`}
        value={rule.interpolation}
        onValueChange={handleInterpolationChange}
        className='flex shrink-0 gap-3'
      >
        {INTERPOLATION_OPTIONS.map((o) => (
          <label
            key={o.value}
            htmlFor={`${groupId}-${o.value}`}
            className='flex cursor-pointer items-center gap-1.5 text-xs'
          >
            <RadioGroupItem id={`${groupId}-${o.value}`} value={o.value} aria-label={o.label} />
            <span>{o.label}</span>
          </label>
        ))}
      </RadioGroup>

      <button
        type='button'
        onClick={onDelete}
        aria-label='削除'
        className='shrink-0 rounded-sm p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
      >
        <Trash2 className='size-4' />
      </button>
    </div>
  );
}
