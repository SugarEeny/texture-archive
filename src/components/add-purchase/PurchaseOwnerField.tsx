import { useState } from 'react';
import { LayoutGrid, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usageBoundaryLabel } from '@/utils/entitySuggestions';
import { isExistingEntityName } from '@/utils/entityNameMatch';
import type { MasterData, EntitySuggestionItem } from '../../services/api';
import type { usePurchaseOwnerField } from '../../hooks/usePurchaseOwnerField';
import { useEntitySuggestions } from '../../contexts/useEntitySuggestions';
import { EntityAutocompleteInput } from '../common/EntityAutocompleteInput';
import { EntityPickerModal } from '../entity-picker/EntityPickerModal';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { OwnerKindSegment } from './OwnerKindSegment';
import {
  PURCHASE_OWNER_LABEL,
  formatPurchaseOwner,
  purchaseOwnerRestoreTarget,
  type PurchaseOwnerInitial,
  type PurchaseOwnerKind
} from '../../utils/purchaseOwner';

type OwnerApi = ReturnType<typeof usePurchaseOwnerField>;

interface Props {
  owner: Pick<
    OwnerApi,
    | 'value'
    | 'setKind'
    | 'setPublisherName'
    | 'selectPublisher'
    | 'setPurchaseAuthorName'
    | 'selectPurchaseAuthor'
  >;
  contentTypeId: string;
  contentTypes: MasterData['contentTypes'];
  /** 必須エラー（キーは form.formErrors.publisher のまま） */
  error?: string;
  /** 入力・選択のたびに呼ぶ（エラーを消す） */
  onEdit?: () => void;
  /** 編集画面: 種類と値のどちらかが初期値と違う */
  modified?: boolean;
  /** 編集画面: 変更ありのリセット（種類と値を 1 単位で戻す） */
  onReset?: () => void;
  /** 編集画面: 「元: サークル「X」」の表示に使う初期値 */
  initial?: PurchaseOwnerInitial;
  /** ダイアログの中に置くとき 'stacked'（一覧から選ぶモーダルを上に重ねる） */
  pickerLayer?: 'base' | 'stacked';
}

/**
 * 購入の持ち主（サークル / 作者）の入力欄。ラベル行の枠なしタブで種類を選び、入力欄は 1 つ。
 * 種類ごとに値を覚えるので、切り替えた直後に今の種類が空なら「戻す」リンクを出す。
 * 新規作成の注記は欄の下に success 色（NewEntityHint の「(新規作成)」は使わない）。
 */
export function PurchaseOwnerField({
  owner,
  contentTypeId,
  contentTypes,
  error,
  onEdit,
  modified,
  onReset,
  initial,
  pickerLayer
}: Props) {
  const { publishers, creators, isLoaded } = useEntitySuggestions();
  const [pickerOpen, setPickerOpen] = useState(false);
  const { value } = owner;
  const { kind } = value;
  const isPublisher = kind === 'publisher';
  const label = PURCHASE_OWNER_LABEL[kind];
  const name = value[kind].name;
  const entities = isPublisher ? publishers : creators;

  // 候補が未取得のとき entities は空へ縮退し「全件が新規」に化けるので isLoaded で守る
  const isNew = isLoaded && name !== '' && !isExistingEntityName(entities, name);
  const restore = purchaseOwnerRestoreTarget(value);

  const change = (v: string) => {
    if (isPublisher) owner.setPublisherName(v);
    else owner.setPurchaseAuthorName(v);
    onEdit?.();
  };
  // 候補から選んだときは id ごと確定させる（名前だけ渡すと同名別人に化ける）
  const select = (person: EntitySuggestionItem) => {
    if (isPublisher) owner.selectPublisher(person);
    else owner.selectPurchaseAuthor(person);
    onEdit?.();
  };
  // 種類を替えたら前の種類のエラーは意味を失うので、入力と同じく消す
  const changeKind = (k: PurchaseOwnerKind) => {
    owner.setKind(k);
    onEdit?.();
  };
  const commit = (people: EntitySuggestionItem[]) => {
    const [first] = people;
    if (first !== undefined) select(first);
  };

  return (
    <div className='space-y-1.5' id='field-publisher'>
      <div className='flex min-h-5 items-center gap-1.5'>
        <OwnerKindSegment value={kind} onChange={changeKind} />
        <span className='text-sm text-destructive'>*</span>
        {modified && onReset && (
          <button
            type='button'
            aria-label='パブリッシャー / 作者を元に戻す'
            onClick={onReset}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      <div className='flex items-center gap-1.5'>
        <div className='min-w-0 flex-1'>
          <EntityAutocompleteInput
            key={kind}
            kind={isPublisher ? 'publisher' : 'creator'}
            value={name}
            onChange={change}
            onSelectEntity={select}
            entities={entities}
            contentTypeId={contentTypeId}
            boundaryLabel={usageBoundaryLabel(contentTypeId, contentTypes)}
            placeholder={`${label}名を入力（新規 or 既存）`}
            className={cn(error && 'border-destructive', modified && MODIFIED_INPUT)}
          />
        </div>
        <button
          type='button'
          aria-label='一覧から選ぶ'
          onClick={() => setPickerOpen(true)}
          className='shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground'
        >
          <LayoutGrid size={16} />
        </button>
      </div>
      {error && <p className='text-xs text-destructive'>{error}</p>}
      {isNew && (
        <p data-testid='owner-new-hint' className='text-xs text-success'>
          新しい{label}として作ります
        </p>
      )}
      {restore && (
        <button
          type='button'
          onClick={() => changeKind(restore.kind)}
          className='text-xs text-primary hover:underline'
        >
          {formatPurchaseOwner(restore.kind, restore.name)}に戻す
        </button>
      )}
      {modified && initial && initial.name && (
        <p className='text-xs text-muted-foreground'>
          元: {formatPurchaseOwner(initial.kind, initial.name)}
        </p>
      )}
      {/* 役割の概念が無い欄なので creatorTypes は渡さない（役割セレクトを出さない） */}
      <EntityPickerModal
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind={isPublisher ? 'publisher' : 'creator'}
        title={`${label}を選択`}
        contentTypeId={contentTypeId}
        contentTypes={contentTypes}
        selectionMode='single'
        layer={pickerLayer}
        onCommit={commit}
      />
    </div>
  );
}
