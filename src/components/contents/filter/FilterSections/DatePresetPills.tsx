import { useState } from 'react';
import { DATE_PRESETS, datePresetRange, todayParts } from '@/utils/contentsFilter/datePresets';
import { PillButton } from './PillButton';
import type { FilterState } from '../../../../types/ui';

/**
 * 日付範囲の相対の期間ピル（今月 / 先月 / … / 直近 1 年）。見出しの下、入力欄の上に折り返して並べる。
 * 選択中のピルをもう一度押すと解除（印と from / to を消す）。
 * 今日はレンダー中に new Date() を読まず、初期値で 1 回だけ取る。
 * 印と from / to は 1 回の更新で書く（setSearchParams の関数更新は同 tick で合成されないため）。
 */
export function DatePresetPills({
  label,
  presetKey,
  fromKey,
  toKey,
  draft,
  onUpdate
}: {
  label: string;
  presetKey: 'purchaseDatePreset' | 'releaseDatePreset';
  fromKey: keyof FilterState;
  toKey: keyof FilterState;
  draft: FilterState;
  onUpdate: (partial: Partial<FilterState>) => void;
}) {
  const [today] = useState(() => todayParts(new Date()));
  const current = draft[presetKey];
  return (
    <div className='mb-2 flex flex-wrap gap-1'>
      {DATE_PRESETS.map((p) => (
        <PillButton
          key={p.value}
          size='sm'
          selected={current === p.value}
          aria-label={`${label}を${p.label}にする`}
          onClick={() => {
            if (current === p.value) {
              onUpdate({ [presetKey]: null, [fromKey]: null, [toKey]: null });
              return;
            }
            const { from, to } = datePresetRange(p.value, today);
            onUpdate({ [presetKey]: p.value, [fromKey]: from, [toKey]: to });
          }}
        >
          {p.label}
        </PillButton>
      ))}
    </div>
  );
}
