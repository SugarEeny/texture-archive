// ImportReviewSection の行1つぶんの見た目。種別ごとに小さく分け、判断（何を出すか）は
// 持たない。250行の絶対上限に収めるため、外殻（ImportReviewSection.tsx）とは別ファイルにしてある。

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { usageBoundaryLabel } from '@/utils/entitySuggestions';
import { isExistingEntityName } from '@/utils/entityNameMatch';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';
import type { EntitySuggestionItem } from '@/services/api';
import { useEntitySuggestions } from '../../../contexts/useEntitySuggestions';
import { useMasterData } from '../../../contexts/useMasterData';
import { EntityAutocompleteInput } from '../../common/EntityAutocompleteInput';
import { NewEntityHint } from '../../common/NewEntityHint';
import type { ReviewRow } from '../../../utils/fileMetadata/buildReviewRows';

/** 警告は枠に置く（design_system §1.4 / 7.3。既存の未割当バッジと同じ意匠） */
const WARNING_PILL =
  'inline-flex h-5.5 shrink-0 items-center rounded-full border border-warning px-2 text-[11px] font-medium text-warning';
/** UnifiedModal の中の Portal は z-[80] にしないとカード背面に開く（規約） */
const SELECT_CONTENT = 'z-[80]';

export interface ImportReviewHandlers {
  onContentTypeChange: (id: string) => void;
  onRoleChange: (index: number, roleId: string) => void;
  onCreateTag: (name: string) => void;
  onDismissTag: (name: string) => void;
  onTermChange: (termKind: 'workFormat' | 'ageRating', id: string) => void;
  /** title は entityId 常に null。primaryEntity は候補選択時だけ id が入る */
  onRequiredChange: (
    field: 'title' | 'primaryEntity',
    value: string,
    entityId: number | null
  ) => void;
}

export function ContentTypeRowView({
  row,
  onChange
}: {
  row: Extract<ReviewRow, { kind: 'contentType' }>;
  onChange: (id: string) => void;
}) {
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3'>
      <span className='text-sm font-medium'>作品形式</span>
      <Select value={row.value} onValueChange={onChange}>
        <SelectTrigger className='ml-auto h-8 w-40 text-xs' aria-label='作品形式を選ぶ'>
          <SelectValue placeholder='作品形式を選ぶ' />
        </SelectTrigger>
        <SelectContent className={SELECT_CONTENT}>
          {row.choices.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function RoleRowView({
  row,
  creatorTypes,
  onRoleChange
}: {
  row: Extract<ReviewRow, { kind: 'role' }>;
  creatorTypes: { id: string; name: string }[];
  onRoleChange: (index: number, roleId: string) => void;
}) {
  return (
    <div className='space-y-1 py-3'>
      <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
        <div className='flex min-w-0 items-center gap-1.5'>
          <span className={WARNING_PILL}>未割当</span>
          <span className='truncate text-sm font-semibold'>{row.name}</span>
          <span className='shrink-0 text-[11px] font-medium text-muted-foreground'>
            {row.sourceRole}
          </span>
        </div>
        <Select value='' onValueChange={(v) => onRoleChange(row.index, v)}>
          <SelectTrigger
            className='ml-auto h-7 w-28 shrink-0 text-xs'
            aria-label={`${row.name} の役割`}
          >
            <SelectValue placeholder='役割を選ぶ' />
          </SelectTrigger>
          <SelectContent className={SELECT_CONTENT}>
            {creatorTypes.map((ct) => (
              <SelectItem key={ct.id} value={ct.id}>
                {ct.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <p className='text-xs text-muted-foreground'>
        「{row.sourceRole}」は対応表に無い表記です。選ぶと次回から自動で入ります
      </p>
    </div>
  );
}

export function TagRowView({
  row,
  onCreateTag,
  onDismissTag
}: {
  row: Extract<ReviewRow, { kind: 'tag' }>;
  onCreateTag: (name: string) => void;
  onDismissTag: (name: string) => void;
}) {
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3'>
      <div className='flex min-w-0 items-center gap-1.5'>
        <span className={WARNING_PILL}>新規</span>
        <span className='truncate text-sm font-semibold'>{row.name}</span>
        <span className='shrink-0 text-[11px] font-medium text-muted-foreground'>タグ</span>
      </div>
      <div className='ml-auto flex shrink-0 gap-1.5'>
        <Button type='button' variant='outline' size='sm' onClick={() => onCreateTag(row.name)}>
          作成して取り込む
        </Button>
        <Button type='button' variant='ghost' size='sm' onClick={() => onDismissTag(row.name)}>
          外す
        </Button>
      </div>
    </div>
  );
}

export function TermRowView({
  row,
  onTermChange
}: {
  row: Extract<ReviewRow, { kind: 'term' }>;
  onTermChange: (termKind: 'workFormat' | 'ageRating', id: string) => void;
}) {
  const microLabel = row.termKind === 'workFormat' ? '作品形式' : 'レーティング';
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3'>
      <div className='flex min-w-0 items-center gap-1.5'>
        <span className={WARNING_PILL}>未割当</span>
        <span className='truncate text-sm font-semibold'>{row.sourceTerm}</span>
        <span className='shrink-0 text-[11px] font-medium text-muted-foreground'>{microLabel}</span>
      </div>
      <Select value={row.value ?? ''} onValueChange={(v) => onTermChange(row.termKind, v)}>
        <SelectTrigger
          className='ml-auto h-7 w-40 shrink-0 text-xs'
          aria-label={`${microLabel} を選ぶ`}
        >
          <SelectValue placeholder={`${microLabel}を選ぶ`} />
        </SelectTrigger>
        <SelectContent className={SELECT_CONTENT}>
          {row.options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** 候補（本名・別名とも）に無い＝保存時に新規作成される */
function isNewEntry(value: string, suggestions: readonly EntitySuggestionItem[]): boolean {
  return value !== '' && !isExistingEntityName(suggestions, value);
}

export function RequiredRowView({
  row,
  primaryEntityKind,
  contentTypeId,
  onRequiredChange
}: {
  row: Extract<ReviewRow, { kind: 'required' }>;
  primaryEntityKind: EntityPickerKind;
  contentTypeId: string;
  onRequiredChange: ImportReviewHandlers['onRequiredChange'];
}) {
  const suggestions = useEntitySuggestions();
  const masterData = useMasterData();
  const entities =
    primaryEntityKind === 'publisher' ? suggestions.publishers : suggestions.creators;

  if (row.field === 'title') {
    return (
      <div className='space-y-1 py-3'>
        <Label htmlFor='import-review-title'>
          {row.label} <span className='text-destructive'>*</span>
        </Label>
        <Input
          id='import-review-title'
          className='h-8'
          value={row.value}
          onChange={(e) => onRequiredChange('title', e.target.value, null)}
          placeholder='作品タイトルを入力'
        />
      </div>
    );
  }

  return (
    <div className='space-y-1 py-3'>
      <Label htmlFor='import-review-primary-entity'>
        {row.label} <span className='text-destructive'>*</span>
        {/* 読み込み前に候補だけを見ると「全件が新規」に化けるので出さない（SeriesSelectField と同じ） */}
        <NewEntityHint show={suggestions.isLoaded && isNewEntry(row.value, entities)} />
      </Label>
      <EntityAutocompleteInput
        id='import-review-primary-entity'
        kind={primaryEntityKind}
        value={row.value}
        onChange={(value) => onRequiredChange('primaryEntity', value, null)}
        onSelectEntity={(person) => onRequiredChange('primaryEntity', person.name, person.id)}
        entities={entities}
        contentTypeId={contentTypeId}
        boundaryLabel={usageBoundaryLabel(contentTypeId, masterData?.contentTypes ?? [])}
        placeholder={`${row.label}を入力（新規 or 既存）`}
      />
    </div>
  );
}
