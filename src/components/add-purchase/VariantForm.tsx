import { useMemo, useCallback } from 'react';
import { FileSlot } from '../../utils/fileUtils';
import type { MasterData, TagSuggestion, TagCategory } from '../../services/api';
import { Card, CardContent } from '@/components/ui/card';
import { FORM_CARD, FORM_CARD_CONTENT } from '../common/formCardClasses';
import { cn } from '@/lib/utils';
import { VariantBasicFields } from './VariantBasicFields';
import { VariantCreatorSection } from './VariantCreatorSection';
import { VariantTagSection } from './VariantTagSection';
import { ScoreField } from './ScoreField';
import { SectionHeading } from './SectionHeading';

type TagEntry = NonNullable<FileSlot['tags']>[number];

interface VariantFormProps {
  slot: FileSlot;
  /** 既存バリアントの初期値（編集ページのみ）。提供時に差分検出・リセットを有効化 */
  initialSlot?: FileSlot;
  /** 外部から注入する互換作品形式（編集ページが DB ファイルから算出して渡す） */
  compatibleContentTypes?: { id: string; name: string }[];
  /** アップロード済みで作品形式を変更できないとき（編集ページのみ渡す） */
  contentTypeLocked?: boolean;
  masterData: MasterData;
  hasError?: boolean;
  className?: string;
  onUpdate: (id: string, changes: Partial<FileSlot>) => void;
  mainTags: TagEntry[];
  allTags: TagSuggestion[];
  tagCategories: TagCategory[];
}

export function VariantForm({
  slot,
  initialSlot,
  compatibleContentTypes,
  contentTypeLocked,
  masterData,
  hasError,
  className,
  onUpdate,
  mainTags,
  allTags,
  tagCategories
}: VariantFormProps) {
  // 差分検出
  const modifiedFields = useMemo<Set<string>>(() => {
    if (!initialSlot) return new Set();
    const fields = new Set<string>();
    if (slot.contentTypeId !== initialSlot.contentTypeId) fields.add('contentTypeId');
    if ((slot.maturityRatingId ?? '') !== (initialSlot.maturityRatingId ?? ''))
      fields.add('maturityRatingId');
    return fields;
  }, [slot.contentTypeId, slot.maturityRatingId, initialSlot]);

  const creatorsModified = useMemo(() => {
    if (!initialSlot) return false;
    const curr = slot.creators ?? [],
      init = initialSlot.creators ?? [];
    if (curr.length !== init.length) return true;
    return curr.some((c, i) => c.name !== init[i]?.name || c.roleId !== init[i]?.roleId);
  }, [slot.creators, initialSlot]);

  const tagsModified = useMemo(() => {
    if (!initialSlot) return false;
    const curr = slot.tags ?? [],
      init = initialSlot.tags ?? [];
    if (curr.length !== init.length) return true;
    return curr.some((t, i) => t.id !== init[i]?.id);
  }, [slot.tags, initialSlot]);

  const scoreModified = useMemo(
    () => !!initialSlot && (slot.score ?? null) !== (initialSlot.score ?? null),
    [slot.score, initialSlot]
  );

  // リセットコールバック
  const handleResetField = useCallback(
    (field: string) => {
      if (!initialSlot) return;
      if (field === 'contentTypeId')
        onUpdate(slot.id, { contentTypeId: initialSlot.contentTypeId });
      if (field === 'maturityRatingId')
        onUpdate(slot.id, { maturityRatingId: initialSlot.maturityRatingId });
    },
    [initialSlot, slot.id, onUpdate]
  );

  const resetCreators = useCallback(() => {
    if (!initialSlot) return;
    onUpdate(slot.id, { creators: initialSlot.creators ?? [] });
  }, [initialSlot, slot.id, onUpdate]);

  const resetTags = useCallback(() => {
    if (!initialSlot) return;
    onUpdate(slot.id, { tags: initialSlot.tags ?? [] });
  }, [initialSlot, slot.id, onUpdate]);

  const resetScore = useCallback(() => {
    if (!initialSlot) return;
    onUpdate(slot.id, { score: initialSlot.score ?? null });
  }, [initialSlot, slot.id, onUpdate]);

  return (
    <Card className={cn(FORM_CARD, className)}>
      <CardContent className={FORM_CARD_CONTENT}>
        <div className='py-5 space-y-4'>
          <SectionHeading isModified={modifiedFields.size > 0 || scoreModified}>
            基本情報
          </SectionHeading>
          <VariantBasicFields
            slot={slot}
            masterData={masterData}
            hasError={hasError}
            onUpdate={onUpdate}
            maturityRatings={masterData.maturityRatings}
            compatibleContentTypes={compatibleContentTypes}
            contentTypeLocked={contentTypeLocked}
            modifiedFields={modifiedFields}
            onResetField={initialSlot ? handleResetField : undefined}
          />
          <ScoreField
            score={slot.score ?? null}
            onChange={(v) => onUpdate(slot.id, { score: v })}
            isModified={scoreModified}
            onReset={initialSlot ? resetScore : undefined}
          />
        </div>
        <VariantCreatorSection
          slot={slot}
          masterData={masterData}
          onUpdate={onUpdate}
          isModified={creatorsModified}
          onReset={initialSlot ? resetCreators : undefined}
        />
        <VariantTagSection
          slot={slot}
          allTags={allTags}
          tagCategories={tagCategories}
          mainTags={mainTags}
          onUpdate={onUpdate}
          isModified={tagsModified}
          onReset={initialSlot ? resetTags : undefined}
        />
      </CardContent>
    </Card>
  );
}
