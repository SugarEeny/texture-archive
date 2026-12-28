import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { ChoiceCardGroup } from '../common/ChoiceCardGroup';
import { INTERPOLATION_OPTIONS, buildInterpolationNote } from '../viewer/viewerSettingsOptions';
import { InterpolationRuleRow } from './InterpolationRuleRow';
import { InterpolationRuleAddDialog } from './InterpolationRuleAddDialog';
import { useTagData } from '../../contexts/useTagData';
import type {
  ImageInterpolation,
  ImageInterpolationRule,
  ViewerImageCommonSettings
} from '../../types/viewer';

interface Props {
  value: ViewerImageCommonSettings;
  onChange: (next: ViewerImageCommonSettings) => void;
}

/** 拡大時の補間（全体の既定 + タグごとの自動適用ルール）。「拡大表示」の節の中に置く */
export function ViewerInterpolationSection({ value, onChange }: Props) {
  const { allTags, isLoaded } = useTagData();
  const [addOpen, setAddOpen] = useState(false);
  const rules = value.interpolationRules;

  // 行ごとに allTags.find すると O(行数 × タグ数) になるので Map を1つ作って配る
  const tagById = useMemo(() => new Map(allTags.map((t) => [t.id, t])), [allTags]);

  const setRules = (next: ImageInterpolationRule[]) =>
    onChange({ ...value, interpolationRules: next });

  const handleRuleChange = (index: number, updated: ImageInterpolationRule) =>
    setRules(rules.map((r, i) => (i === index ? updated : r)));

  const handleDelete = (index: number) => setRules(rules.filter((_, i) => i !== index));

  const handleMove = (index: number, dir: -1 | 1) => {
    const swap = index + dir;
    if (swap < 0 || swap >= rules.length) return;
    const next = [...rules];
    [next[index], next[swap]] = [next[swap], next[index]];
    setRules(next);
  };

  const handleAdd = (rule: ImageInterpolationRule) => setRules([...rules, rule]);

  return (
    <div className='space-y-4'>
      <ChoiceCardGroup
        label='拡大時の補間'
        value={value.interpolation}
        onChange={(v) => onChange({ ...value, interpolation: v as ImageInterpolation })}
        options={INTERPOLATION_OPTIONS}
        description={buildInterpolationNote(null)}
      />

      <div data-setting='タグごとの自動適用' className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <div>
            <p data-setting-label className='text-base font-medium'>
              タグごとの自動適用（上から優先）
            </p>
            <p className='text-xs text-muted-foreground'>
              最初に一致した1件だけが使われます。よく使うルールほど上に置いてください。
            </p>
          </div>
          <Button
            size='sm'
            variant='outline'
            onClick={() => setAddOpen(true)}
            className='shrink-0 gap-1'
          >
            <Plus className='size-3.5' />
            ルールを追加
          </Button>
        </div>

        {rules.length === 0 ? (
          <p className='rounded-lg bg-muted px-3 py-6 text-center text-xs text-muted-foreground'>
            ルールはまだありません。特定のタグの作品だけ補間を変えたいときに追加してください。
          </p>
        ) : (
          <div className='flex flex-col gap-2'>
            {rules.map((rule, i) => (
              <InterpolationRuleRow
                key={rule.tagId}
                rule={rule}
                index={i}
                total={rules.length}
                tag={tagById.get(rule.tagId)}
                tagsLoaded={isLoaded}
                onChange={(updated) => handleRuleChange(i, updated)}
                onDelete={() => handleDelete(i)}
                onMoveUp={() => handleMove(i, -1)}
                onMoveDown={() => handleMove(i, 1)}
              />
            ))}
          </div>
        )}
      </div>

      {/* 開いている間だけマウントし、閉じたら選択状態を捨てる（リセット用の effect を持たない） */}
      {addOpen && (
        <InterpolationRuleAddDialog
          open
          onOpenChange={setAddOpen}
          disabledTagIds={rules.map((r) => r.tagId)}
          onAdd={handleAdd}
        />
      )}
    </div>
  );
}
