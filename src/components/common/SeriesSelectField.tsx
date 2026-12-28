import { useState } from 'react';
import { LayoutGrid, RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { usageBoundaryLabel } from '@/utils/entitySuggestions';
import { isExistingEntityName } from '@/utils/entityNameMatch';
import type { ContentType, EntitySuggestionItem } from '../../services/api';
import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import { EntityAutocompleteInput } from './EntityAutocompleteInput';
import { EntityPickerModal } from '../entity-picker/EntityPickerModal';
import { MODIFIED_INPUT } from './modifiedStyles';
import { NewEntityHint } from './NewEntityHint';

/** リセット対象のキーは3画面とも 'seriesName' で共通なので、呼び出し側に選ばせない */
const FIELD_KEY = 'seriesName';

interface Props {
  /** input の id / label の htmlFor。同一ページで衝突しないよう呼び出し側が決める */
  id: string;
  value: string;
  /** 手入力・候補選択・モーダル確定のすべてがこの1本を通る（id は運ばない） */
  onChange: (value: string) => void;
  /**
   * 選択中の作品形式。候補の実績順と区切り見出しの母数になる。
   * **必須**にしてあるのは、既定値付き optional にすると渡し忘れが型でもレビューでも
   * 拾えず「その画面だけ静かに総件数順へ劣化する」ため（docs/lessons.md）。
   */
  contentTypeId: string;
  contentTypes: readonly ContentType[];
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

/**
 * 作品追加・編集フォームのシリーズ欄。入力欄・「一覧から選ぶ」モーダル・(新規作成) バッジ・
 * 変更マークを1つに閉じ込め、買い切り / サブスク / SNS の3セクションから共有する。
 * 前例は SubscriptionAuthorField（人物版の同型）。
 *
 * シリーズは `title` が `@unique` なので同名別シリーズが存在せず、**id を運ばない**。
 * 名前だけ送れば保存時に resolveSeries の find-or-create が一意に解決する。
 */
export function SeriesSelectField({
  id,
  value,
  onChange,
  contentTypeId,
  contentTypes,
  modifiedFields,
  onResetField
}: Props) {
  const { series, seriesLoaded } = useEntitySuggestions();
  const [pickerOpen, setPickerOpen] = useState(false);

  // モーダルは selectionMode='single' で1件しか返さない。将来その実装が変わっても
  // この欄が壊れないよう、先頭1件だけ採用する防御は残す
  const commitSeries = (selected: EntitySuggestionItem[]) => {
    const [first] = selected;
    if (first !== undefined) onChange(first.name);
  };

  // 判定のソースは候補一覧に一本化する（候補に出ているのに「新規」と言うズレを作らない）。
  // 比較ルール（NFC 完全一致・大小を畳まない・trim しない）は isExistingEntityName に集約。
  // 本名だけでなく別名にも一致すれば既存扱い（保存時の解決順「本名 → 別名 → 新規作成」）。
  //
  // seriesLoaded で守るのは、候補が未取得 / 取得失敗のとき series が空配列へ縮退し、
  // 「全件が新規」に化けるため（旧実装はアプリ起動時ロード済みの masterData を見ていた）。
  const isNew = seriesLoaded && value !== '' && !isExistingEntityName(series, value);
  const isModified = modifiedFields?.has(FIELD_KEY) ?? false;

  return (
    <div className='space-y-1.5'>
      <div className='flex min-h-5 items-center gap-1.5'>
        <Label htmlFor={id}>
          シリーズ
          <NewEntityHint show={isNew} />
        </Label>
        {isModified && (
          <button
            type='button'
            aria-label='シリーズを元に戻す'
            onClick={() => onResetField?.(FIELD_KEY)}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <div className='flex items-center gap-1.5'>
        <div className='min-w-0 flex-1'>
          <EntityAutocompleteInput
            kind='series'
            id={id}
            value={value}
            onChange={onChange}
            onSelectEntity={(entity) => onChange(entity.name)}
            entities={series}
            contentTypeId={contentTypeId}
            boundaryLabel={usageBoundaryLabel(contentTypeId, contentTypes)}
            placeholder='シリーズ名を入力または選択'
            className={cn(isModified && MODIFIED_INPUT)}
          />
        </div>
        {/* ラベルを人物側の「一覧から選ぶ」と分けておく。同じセクションに2つ並ぶため */}
        <button
          type='button'
          aria-label='シリーズを一覧から選ぶ'
          onClick={() => setPickerOpen(true)}
          className='shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground'
        >
          <LayoutGrid size={16} />
        </button>
      </div>
      {/* 役割の概念が無い欄なので creatorTypes は渡さない（役割セレクトを出さない） */}
      <EntityPickerModal
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind='series'
        title='シリーズを選択'
        contentTypeId={contentTypeId}
        contentTypes={contentTypes}
        selectionMode='single'
        onCommit={commitSeries}
        onUseQueryAsNew={onChange}
      />
    </div>
  );
}
