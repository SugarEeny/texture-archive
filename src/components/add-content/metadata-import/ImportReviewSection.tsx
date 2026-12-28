import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';
import type { ReviewRow } from '../../../utils/fileMetadata/buildReviewRows';
import {
  ContentTypeRowView,
  RoleRowView,
  TagRowView,
  TermRowView,
  RequiredRowView,
  type ImportReviewHandlers
} from './ImportReviewRowViews';

export type { ImportReviewHandlers } from './ImportReviewRowViews';

/** 見出し（eyebrow + 件数バッジ）。ImportReadySection の見出しと同じ高さに揃える */
function ReviewSectionHead({ count }: { count: number }) {
  return (
    <div className='flex min-h-8 items-center gap-1.5'>
      <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        要確認
      </span>
      <span
        data-testid='review-count-badge'
        className='flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-muted px-1 text-[11px] font-semibold text-muted-foreground'
      >
        {count}
      </span>
    </div>
  );
}

interface Props {
  rows: ReviewRow[];
  creatorTypes: { id: string; name: string }[];
  /** 必須欄（代表者）の候補母集団。購入 = publisher、他 = creator */
  primaryEntityKind: EntityPickerKind;
  /** フォームの現在の作品形式。候補の絞り込みに使う */
  contentTypeId: string;
  handlers: ImportReviewHandlers;
}

/**
 * 「要確認」= 人の判断が要る行の一覧。行の並び・出し分けは buildReviewRows が決め、
 * ここは種別ごとの見た目を描くだけ（判断は持たない）。行1つぶんの見た目は
 * ImportReviewRowViews.tsx（250行の絶対上限に収めるための分割）。
 * 0 行でも見出しは出す（左右 2 列のダイアログでは列の名前を兼ねる）。空状態は 1 行に留める
 * （理由は ImportReadySection と同じ）。
 */
export function ImportReviewSection({
  rows,
  creatorTypes,
  primaryEntityKind,
  contentTypeId,
  handlers
}: Props) {
  if (rows.length === 0) {
    return (
      <section className='space-y-2'>
        <ReviewSectionHead count={0} />
        <p className='text-xs font-medium text-muted-foreground'>確認が必要な項目はありません</p>
      </section>
    );
  }

  return (
    <section className='space-y-2'>
      <ReviewSectionHead count={rows.length} />

      <div className='divide-y divide-border'>
        {rows.map((row) => {
          switch (row.kind) {
            case 'contentType':
              return (
                <ContentTypeRowView
                  key='contentType'
                  row={row}
                  onChange={handlers.onContentTypeChange}
                />
              );
            case 'role':
              return (
                <RoleRowView
                  key={`role-${row.index}`}
                  row={row}
                  creatorTypes={creatorTypes}
                  onRoleChange={handlers.onRoleChange}
                />
              );
            case 'tag':
              return (
                <TagRowView
                  key={`tag-${row.name}`}
                  row={row}
                  onCreateTag={handlers.onCreateTag}
                  onDismissTag={handlers.onDismissTag}
                />
              );
            case 'term':
              return (
                <TermRowView
                  key={`term-${row.termKind}`}
                  row={row}
                  onTermChange={handlers.onTermChange}
                />
              );
            case 'required':
              return (
                <RequiredRowView
                  key={`required-${row.field}`}
                  row={row}
                  primaryEntityKind={primaryEntityKind}
                  contentTypeId={contentTypeId}
                  onRequiredChange={handlers.onRequiredChange}
                />
              );
          }
        })}
      </div>
    </section>
  );
}
