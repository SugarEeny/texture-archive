import { useMemo, useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { FileSlot } from '../../utils/fileUtils';
import { MasterData } from '../../services/api';
import { Label } from '@/components/ui/label';
import { SelectItem } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { ClearableSelect } from '@/components/common/ClearableSelect';
import { computeCompatibleContentTypes } from '../../utils/contentTypeCompat';
import { collectedFileKindMatchesContentType } from '../../utils/collected/collectedFileKinds';
import { MODIFIED_INPUT } from '../common/modifiedStyles';

interface Props {
  slot: FileSlot;
  masterData: MasterData;
  hasError?: boolean;
  onUpdate: (id: string, changes: Partial<FileSlot>) => void;
  maturityRatings: MasterData['maturityRatings'];
  /** 外部から注入する選択肢（編集ページの restrictToGroup フィルタ用） */
  compatibleContentTypes?: { id: string; name: string }[];
  /** アップロード済みで保存レイアウトが確定しており、選べる作品形式が残っていないとき */
  contentTypeLocked?: boolean;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

export function VariantBasicFields({
  slot,
  masterData,
  hasError,
  onUpdate,
  maturityRatings,
  compatibleContentTypes: externalCompatible,
  contentTypeLocked,
  modifiedFields,
  onResetField
}: Props) {
  const internalCompatible = useMemo(
    () =>
      computeCompatibleContentTypes(
        slot.files.map((f) => f.name),
        masterData
      ),
    [masterData, slot.files]
  );
  // 採録の束を載せた差分は、束の種類に合う作品形式だけにする（サーバーが差分スロットの
  // 作品形式と kind を照合し、合わないと stage が 400 になる）。本体側の
  // `useContentTypeAutoSelect.restrictByCollectedKind` と同じ考え方
  const collectedKind = slot.collectedFiles?.kind;
  const compatibleContentTypes = useMemo(() => {
    const base = externalCompatible ?? internalCompatible;
    return collectedKind
      ? base.filter((ct) => collectedFileKindMatchesContentType(collectedKind, ct.id))
      : base;
  }, [externalCompatible, internalCompatible, collectedKind]);

  const mod = (field: string) => modifiedFields?.has(field) ?? false;

  useEffect(() => {
    if (slot.contentTypeId && !compatibleContentTypes.some((ct) => ct.id === slot.contentTypeId)) {
      onUpdate(slot.id, { contentTypeId: '' });
    } else if (!slot.contentTypeId) {
      // isDefault アサインメントから自動選択（ファイルがある場合のみ）
      const extensions = new Set(
        slot.files.map((f) => f.name.split('.').pop()?.toLowerCase() ?? '')
      );
      for (const ext of extensions) {
        const def = masterData.archiveTypeAssignments.find(
          (a) =>
            a.archiveTypeId === ext &&
            a.isDefault &&
            compatibleContentTypes.some((ct) => ct.id === a.contentTypeId)
        );
        if (def) {
          onUpdate(slot.id, { contentTypeId: def.contentTypeId });
          return;
        }
      }
      if (compatibleContentTypes.length === 1) {
        onUpdate(slot.id, { contentTypeId: compatibleContentTypes[0].id });
      }
    }
  }, [
    compatibleContentTypes,
    slot.contentTypeId,
    slot.id,
    slot.files,
    masterData.archiveTypeAssignments,
    onUpdate
  ]);

  return (
    <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
      <div className='space-y-1.5'>
        <div className='flex items-center gap-1.5'>
          <Label>
            作品形式 <span className='text-destructive'>*</span>
          </Label>
          {mod('contentTypeId') && onResetField && (
            <button
              type='button'
              aria-label='作品形式をリセット'
              onClick={() => onResetField('contentTypeId')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <ClearableSelect
          value={slot.contentTypeId || ''}
          onValueChange={(v) => onUpdate(slot.id, { contentTypeId: v })}
          onClear={() => onUpdate(slot.id, { contentTypeId: '' })}
          placeholder='選択してください'
          triggerAriaLabel='作品形式'
          clearAriaLabel='作品形式をクリア'
          disabled={contentTypeLocked}
          triggerClassName={cn(
            'w-full',
            hasError && 'border-destructive ring-destructive',
            mod('contentTypeId') && MODIFIED_INPUT
          )}
        >
          {compatibleContentTypes.map((ct) => (
            <SelectItem key={ct.id} value={ct.id}>
              {ct.name}
            </SelectItem>
          ))}
        </ClearableSelect>
        {contentTypeLocked && (
          <p className='text-xs text-muted-foreground'>アップロード済みのため変更できません</p>
        )}
        {hasError && <p className='text-xs text-destructive'>作品形式を選択してください</p>}
      </div>
      <div className='space-y-1.5'>
        <div className='flex items-center gap-1.5'>
          <Label>年齢区分</Label>
          {mod('maturityRatingId') && onResetField && (
            <button
              type='button'
              aria-label='年齢区分をリセット'
              onClick={() => onResetField('maturityRatingId')}
              className='text-muted-foreground hover:text-foreground'
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        <ClearableSelect
          value={slot.maturityRatingId || ''}
          onValueChange={(v) => onUpdate(slot.id, { maturityRatingId: v || undefined })}
          onClear={() => onUpdate(slot.id, { maturityRatingId: undefined })}
          placeholder='引き継ぎ（メインと同じ）'
          clearAriaLabel='年齢区分をクリア'
          triggerAriaLabel='年齢区分'
          triggerClassName={cn('w-full', mod('maturityRatingId') && MODIFIED_INPUT)}
        >
          {maturityRatings.map((mr) => (
            <SelectItem key={mr.id} value={mr.id}>
              {mr.name}
            </SelectItem>
          ))}
        </ClearableSelect>
      </div>
    </div>
  );
}
