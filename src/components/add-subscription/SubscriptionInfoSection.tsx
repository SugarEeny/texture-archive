import { useState, useEffect, useCallback, useMemo } from 'react';
import { RotateCcw } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { AutocompleteInput } from '../common/AutocompleteInput';
import { SeriesSelectField } from '../common/SeriesSelectField';
import { SubscriptionAuthorField } from './SubscriptionAuthorField';
import { SectionHeading } from '../add-purchase/SectionHeading';
import { CreatePriceRecordInput, ContentType, EntitySuggestionItem } from '../../services/api';
import { useSubscriptionPlansForAuthor } from '../../hooks/useSubscriptionPlansForAuthor';
import { isSameEntityName } from '@/utils/entityNameMatch';
import { MODIFIED_INPUT } from '../common/modifiedStyles';
import { NewEntityHint } from '../common/NewEntityHint';
import { DateTimeField } from '../add-purchase/DateTimeField';
import { toAcquiredAtInput } from '../../utils/releaseDateTime';

interface Props {
  authorName: string;
  setAuthorName: (v: string) => void;
  /** 確定済みの作者 id。同名別人が居るため、プラン取得は名前より id を優先する */
  authorId?: number | null;
  /** 候補から選んだとき。id が確定している */
  onSelectAuthor: (person: EntitySuggestionItem) => void;
  planName: string;
  setPlanName: (v: string) => void;
  setPlanId: (v: number | '') => void;
  planTier?: number | '';
  setPlanTier?: (v: number | '') => void;
  authorError?: string;
  /** 作者候補の実績順に使う作品形式（SubscriptionAuthorField へそのまま渡す） */
  contentTypeId: string;
  contentTypes: readonly ContentType[];
  seriesName: string;
  setSeriesName: (v: string) => void;
  volNumber?: string;
  setVolNumber?: (v: string) => void;
  onChange: (inputs: CreatePriceRecordInput[]) => void;
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
}

export function SubscriptionInfoSection({
  authorName,
  setAuthorName,
  authorId,
  onSelectAuthor,
  planName,
  setPlanName,
  setPlanId,
  planTier = '',
  setPlanTier,
  authorError,
  contentTypeId,
  contentTypes,
  seriesName,
  setSeriesName,
  volNumber = '',
  setVolNumber,
  onChange,
  modifiedFields,
  onResetField
}: Props) {
  const [acquiredAt, setAcquiredAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const { plans: allPlans, loaded: plansLoaded } = useSubscriptionPlansForAuthor(
    authorId,
    authorName
  );

  // プラン名の一致は**1本の述語**で決める。かつては「id を決める側は完全一致 / バッジは
  // 大小無視」と別々で、'Premium' がある状態で 'premium' と打つとバッジは「既存」なのに
  // planId が付かず、保存のたびに同名プランが増えていた。
  // trim するのは beforeSubmit が planName.trim() で作るため（比較する値と保存する値を揃える）
  const matchedPlan = useMemo(
    () => allPlans.find((p) => isSameEntityName(p.name, planName.trim())),
    [allPlans, planName]
  );

  useEffect(() => {
    setPlanId(matchedPlan ? matchedPlan.id : '');
  }, [matchedPlan, setPlanId]);

  const buildInputs = useCallback((): CreatePriceRecordInput[] => {
    if (!acquiredAt) return [];
    return [
      {
        priceType: 'paid',
        // 時刻が空なら日付だけ（時刻不明）、あれば UTC の ISO（API の読み方は priceRecordAcquiredAt.ts）
        acquiredAt: toAcquiredAtInput(acquiredAt),
        expiresAt: expiresAt || null,
        subscriptionPlanId: matchedPlan ? matchedPlan.id : null
      }
    ];
  }, [acquiredAt, expiresAt, matchedPlan]);

  useEffect(() => {
    onChange(buildInputs());
  }, [buildInputs, onChange]);

  // 一覧を読み込めていない間（および取得失敗のまま）は判定しない。空配列へ縮退するため、
  // ここを守らないと既存プランまで「新規作成」に見える
  const isNewPlan = plansLoaded && planName.trim() !== '' && matchedPlan === undefined;

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading>サブスク情報</SectionHeading>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <SubscriptionAuthorField
          authorName={authorName}
          setAuthorName={setAuthorName}
          onSelectAuthor={onSelectAuthor}
          authorError={authorError}
          contentTypeId={contentTypeId}
          contentTypes={contentTypes}
          modifiedFields={modifiedFields}
          onResetField={onResetField}
        />

        <div className='space-y-1.5'>
          <Label>
            サブスクプラン
            <NewEntityHint show={isNewPlan} />
            {/* 候補には廃止済みも並ぶ（判定と母集団を揃えるため）。引退したプランに
                紐づけていることが見えないと、選んだ側が気づけない */}
            {matchedPlan?.archivedAt != null && (
              <span className='ml-1.5 text-xs font-medium text-muted-foreground'>（廃止済み）</span>
            )}
          </Label>
          <div className='flex gap-2'>
            <div className='flex-1 min-w-0'>
              <AutocompleteInput
                value={planName}
                onChange={setPlanName}
                suggestions={allPlans.map((p) => p.name)}
                placeholder='プラン名を入力または選択'
              />
            </div>
            <Input
              type='number'
              min={1}
              value={planTier === '' ? '' : String(planTier)}
              onChange={(e) => setPlanTier?.(e.target.value === '' ? '' : Number(e.target.value))}
              disabled={!isNewPlan}
              placeholder='tier'
              className='w-20'
            />
          </div>
        </div>
      </div>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <SeriesSelectField
          id='subSeriesName'
          value={seriesName}
          onChange={setSeriesName}
          contentTypeId={contentTypeId}
          contentTypes={contentTypes}
          modifiedFields={modifiedFields}
          onResetField={onResetField}
        />

        <div className='w-40 space-y-1.5'>
          <div className='flex items-center gap-1.5'>
            <Label htmlFor='subVolNumber'>巻数</Label>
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
            id='subVolNumber'
            type='number'
            min='0'
            step='0.5'
            value={volNumber}
            onChange={(e) => setVolNumber?.(e.target.value)}
            placeholder='例: 1, 1.5'
            className={cn(modifiedFields?.has('volNumber') && MODIFIED_INPUT)}
          />
        </div>
      </div>

      <div className='grid grid-cols-1 gap-4 @[400px]:grid-cols-2'>
        <DateTimeField id='acquiredAt' label='契約日' value={acquiredAt} onChange={setAcquiredAt} />
        <div className='space-y-1.5'>
          <Label htmlFor='expiresAt'>有効期限</Label>
          <Input
            id='expiresAt'
            type='date'
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}
