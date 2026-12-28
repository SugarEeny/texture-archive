import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import type { CarryoverFieldId, CarryoverRow } from '../../../utils/carryover/carryoverTypes';
import { MetadataScalarRow } from '../metadata-import/MetadataScalarRow';

interface Props {
  candidate: CarryoverCandidate;
  rows: CarryoverRow[];
  onCancel: () => void;
  onConfirm: (checked: Set<CarryoverFieldId>) => void;
}

/**
 * 引き継ぐ項目を選ぶ本体。行の組み立て（buildCarryoverRows）も反映も外側の担当で、
 * ここが持つのは「どれにチェックが入っているか」だけ。
 * 行の見た目はメタデータ取り込みと揃えるため `MetadataScalarRow` をそのまま使う。
 */
export function CarryoverDialogContent({ candidate, rows, onCancel, onConfirm }: Props) {
  // 初期化関数で1回だけ作る。開いている間に rows が差し替わってもユーザーの選択は動かさない
  const [checked, setChecked] = useState<Set<CarryoverFieldId>>(
    () => new Set(rows.filter((r) => r.defaultChecked).map((r) => r.field))
  );

  const toggle = (field: CarryoverFieldId, next: boolean) =>
    setChecked((prev) => {
      const updated = new Set(prev);
      if (next) updated.add(field);
      else updated.delete(field);
      return updated;
    });

  return (
    <div className='flex max-h-[80vh] w-[min(32rem,90vw)] flex-col'>
      <div className='shrink-0 border-b border-border px-5 py-3.5'>
        <h2 className='text-base font-semibold'>「{candidate.title}」から引き継ぐ</h2>
      </div>

      <div className='min-h-0 flex-1 overflow-y-auto px-5 py-3'>
        {rows.length === 0 && (
          <p className='py-2 text-sm text-muted-foreground'>引き継げる項目がありません</p>
        )}
        {rows.map((row) => (
          <MetadataScalarRow
            key={row.field}
            id={`carryover-${row.field}`}
            label={row.label}
            value={row.nextLabel}
            currentValue={row.currentLabel}
            note={row.note}
            checked={checked.has(row.field)}
            onCheckedChange={(next) => toggle(row.field, next)}
          />
        ))}
      </div>

      <div className='flex shrink-0 justify-end gap-2 border-t border-border px-5 py-3'>
        <Button type='button' variant='ghost' onClick={onCancel}>
          キャンセル
        </Button>
        <Button type='button' disabled={checked.size === 0} onClick={() => onConfirm(checked)}>
          {checked.size}項目を反映
        </Button>
      </div>
    </div>
  );
}
