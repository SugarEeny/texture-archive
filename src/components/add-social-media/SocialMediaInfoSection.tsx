import { useState } from 'react';
import { LayoutGrid, RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { usageBoundaryLabel } from '@/utils/entitySuggestions';
import { isExistingEntityName } from '@/utils/entityNameMatch';
import type { ContentType, EntitySuggestionItem } from '../../services/api';
import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import { EntityAutocompleteInput } from '../common/EntityAutocompleteInput';
import { SeriesSelectField } from '../common/SeriesSelectField';
import { EntityPickerModal } from '../entity-picker/EntityPickerModal';
import { SectionHeading } from '../add-purchase/SectionHeading';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { NewEntityHint } from '../common/NewEntityHint';

interface Props {
  authorName: string;
  /** テキストが手で編集されたとき。呼び出し側はここで id を捨てる */
  setAuthorName: (v: string) => void;
  /** 候補から選んだとき。id が確定している */
  onSelectAuthor: (person: EntitySuggestionItem) => void;
  authorError?: string;
  seriesName: string;
  setSeriesName: (v: string) => void;
  volNumber: string;
  setVolNumber: (v: string) => void;
  /** 選択中の作品形式。候補の実績順と区切り見出しに使う */
  contentTypeId: string;
  contentTypes: readonly ContentType[];
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

export function SocialMediaInfoSection({
  authorName,
  setAuthorName,
  onSelectAuthor,
  authorError,
  seriesName,
  setSeriesName,
  volNumber,
  setVolNumber,
  contentTypeId,
  contentTypes,
  modifiedFields,
  onResetField
}: Props) {
  const { creators, isLoaded } = useEntitySuggestions();
  const [pickerOpen, setPickerOpen] = useState(false);
  const openPicker = () => setPickerOpen(true);
  // モーダルは selectionMode='single' で1人しか返さない。将来その実装が変わっても
  // この欄が壊れないよう、先頭1人だけ採用する防御は残す（id 付きの経路をそのまま通す）
  const commitAuthor = (people: EntitySuggestionItem[]) => {
    const [first] = people;
    if (first !== undefined) onSelectAuthor(first);
  };

  // 本名 → 別名のどちらでも既存扱い（保存時の解決と同じ規則）。候補の読み込み前は
  // 候補だけを見ると「全件が新規」に化けるので出さない（SeriesSelectField と同じ）
  const isNewAuthor = isLoaded && authorName !== '' && !isExistingEntityName(creators, authorName);

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading>ソーシャルメディア情報</SectionHeading>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <div className='space-y-1.5' id='field-author'>
          <div className='flex items-center gap-1.5'>
            <Label htmlFor='authorName'>
              作者名 <span className='text-destructive'>*</span>
              <NewEntityHint show={isNewAuthor} />
            </Label>
            {modifiedFields?.has('authorName') && (
              <button
                type='button'
                aria-label='作者名を元に戻す'
                onClick={() => onResetField?.('authorName')}
                className='text-muted-foreground hover:text-foreground'
              >
                <RotateCcw size={11} />
              </button>
            )}
          </div>
          <div className='flex items-center gap-1.5'>
            <div className='min-w-0 flex-1'>
              <EntityAutocompleteInput
                kind='creator'
                id='authorName'
                value={authorName}
                onChange={setAuthorName}
                onSelectEntity={onSelectAuthor}
                entities={creators}
                contentTypeId={contentTypeId}
                boundaryLabel={usageBoundaryLabel(contentTypeId, contentTypes)}
                placeholder='作者名を入力（新規 or 既存）'
                className={cn(
                  authorError && 'border-destructive',
                  modifiedFields?.has('authorName') && MODIFIED_INPUT
                )}
              />
            </div>
            <button
              type='button'
              aria-label='一覧から選ぶ'
              onClick={openPicker}
              className='shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground'
            >
              <LayoutGrid size={16} />
            </button>
          </div>
          {authorError && <p className='text-xs text-destructive'>{authorError}</p>}
          {/* 役割の概念が無い欄なので creatorTypes は渡さない（役割セレクトを出さない） */}
          <EntityPickerModal
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            kind='creator'
            title='作者を選択'
            contentTypeId={contentTypeId}
            contentTypes={contentTypes}
            selectionMode='single'
            onCommit={commitAuthor}
          />
        </div>

        <SeriesSelectField
          id='seriesName'
          value={seriesName}
          onChange={setSeriesName}
          contentTypeId={contentTypeId}
          contentTypes={contentTypes}
          modifiedFields={modifiedFields}
          onResetField={onResetField}
        />
      </div>

      <div className='w-40 space-y-1.5'>
        <div className='flex items-center gap-1.5'>
          <Label htmlFor='smVolNumber'>巻数</Label>
          {modifiedFields?.has('volNumber') && (
            <button
              type='button'
              aria-label='巻数を元に戻す'
              onClick={() => onResetField?.('volNumber')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <Input
          id='smVolNumber'
          type='number'
          min='0'
          step='0.5'
          value={volNumber}
          onChange={(e) => setVolNumber(e.target.value)}
          placeholder='例: 1, 1.5'
          className={cn(modifiedFields?.has('volNumber') && MODIFIED_INPUT)}
        />
      </div>
    </div>
  );
}
