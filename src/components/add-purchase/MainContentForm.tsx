import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FORM_CARD, FORM_CARD_CONTENT } from '../common/formCardClasses';
import type { MasterData, CreatePriceRecordInput } from '../../services/api';
import type { useAddPurchaseForm } from '../../hooks/useAddPurchaseForm';
import { BasicInfoSection } from './BasicInfoSection';
import { PublisherSeriesSection } from './PublisherSeriesSection';
import { PurchaseInfoSection } from './PurchaseInfoSection';
import { CreatorSection } from './CreatorSection';
import { TagSection } from './TagSection';
import { RelationFormSection } from '../relations/RelationFormSection';

/** 追加する作品はまだ存在しないので、自分自身の除外は要らない */
const NO_IDS: number[] = [];

type FormState = Omit<ReturnType<typeof useAddPurchaseForm>, 'setContentTypeId'> & {
  setContentTypeId: (v: string) => void;
};

interface Props {
  form: FormState;
  masterData: MasterData;
  compatibleContentTypes: { id: string; name: string }[];
  onPriceChange: (inputs: CreatePriceRecordInput[]) => void;
  mainFileName?: string;
  /** タイトル欄の下に差し込む引き継ぎ候補。AddContentShell から渡る */
  carryoverSlot?: ReactNode;
}

export function MainContentForm({
  form,
  masterData,
  compatibleContentTypes,
  onPriceChange,
  mainFileName,
  carryoverSlot
}: Props) {
  return (
    <Card className={FORM_CARD}>
      <CardContent className={FORM_CARD_CONTENT}>
        <BasicInfoSection
          form={form}
          masterData={masterData}
          compatibleContentTypes={compatibleContentTypes}
          platformTypeFilter='purchase'
          mainFileName={mainFileName}
          carryoverSlot={carryoverSlot}
        />
        <PublisherSeriesSection form={form} masterData={masterData} />
        <RelationFormSection drafts={form.relations} selfIds={NO_IDS} />
        <PurchaseInfoSection onChange={onPriceChange} preset={form.pricePreset ?? undefined} />
        <CreatorSection form={form} masterData={masterData} />
        <TagSection form={form} />
      </CardContent>
    </Card>
  );
}
