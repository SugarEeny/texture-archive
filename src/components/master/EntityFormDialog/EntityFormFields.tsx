import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FieldRenderer } from './FieldRenderer';
import { isFieldVisible } from './fields';
import { groupFieldRows } from './fieldRows';
import type { FieldDef, FieldRow } from './fields';
import type { FieldsStateApi } from './useFieldsState';

interface Props {
  fields: ReadonlyArray<FieldDef>;
  state: FieldsStateApi;
  initialValues?: Record<string, unknown>;
  slotsAfter?: Partial<Record<string, () => ReactNode>>;
  slotsBeside?: Partial<Record<string, () => ReactNode>>;
  rows?: ReadonlyArray<FieldRow>;
}

/** 表示中の欄と、その `slotsAfter` / `slotsBeside` / 横並びの行（`rows`）を描く */
export function EntityFormFields({
  fields,
  state,
  initialValues,
  slotsAfter,
  slotsBeside,
  rows
}: Props) {
  const visible = fields.filter((field) => isFieldVisible(field, state.values));
  return (
    <>
      {groupFieldRows(visible, rows).map((seg) =>
        seg.type === 'row' ? (
          <Fragment key={`row:${seg.members[0].key}`}>
            <div
              data-field-row
              className={cn('grid gap-x-6 gap-y-4 items-start', seg.row.gridClass)}
            >
              {seg.members.map((field) => (
                <div key={field.key} className={cn('min-w-0', seg.row.cellClass?.[field.key])}>
                  <FieldRenderer field={field} state={state} initialValues={initialValues} />
                </div>
              ))}
            </div>
            {seg.members.map((field) => (
              <Fragment key={field.key}>{slotsAfter?.[field.key]?.()}</Fragment>
            ))}
          </Fragment>
        ) : (
          <Fragment key={seg.field.key}>
            {slotsBeside?.[seg.field.key] ? (
              <div className='grid gap-4 @lg:grid-cols-[200px_minmax(0,1fr)] @lg:gap-6'>
                <FieldRenderer field={seg.field} state={state} initialValues={initialValues} />
                {slotsBeside[seg.field.key]?.()}
              </div>
            ) : (
              <FieldRenderer field={seg.field} state={state} initialValues={initialValues} />
            )}
            {slotsAfter?.[seg.field.key]?.()}
          </Fragment>
        )
      )}
    </>
  );
}
