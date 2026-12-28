import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FORM_CARD, FORM_CARD_CONTENT } from '../common/formCardClasses';
import type { MasterData, CreatePriceRecordInput } from '../../services/api';
import type { useAddSubscriptionForm } from '../../hooks/useAddSubscriptionForm';
import { BasicInfoSection } from '../add-purchase/BasicInfoSection';
import { SubscriptionInfoSection } from './SubscriptionInfoSection';
import { CreatorSection } from '../add-purchase/CreatorSection';
import { TagSection } from '../add-purchase/TagSection';
import { RelationFormSection } from '../relations/RelationFormSection';

/** 追加する作品はまだ存在しないので、自分自身の除外は要らない */
const NO_IDS: number[] = [];

type FormState = Omit<ReturnType<typeof useAddSubscriptionForm>, 'setContentTypeId'> & {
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

export function MainSubscriptionForm({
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
          platformTypeFilter='subscription'
          mainFileName={mainFileName}
          carryoverSlot={carryoverSlot}
        />
        <SubscriptionInfoSection
          authorName={form.authorName}
          setAuthorName={form.setAuthorName}
          authorId={form.authorId}
          onSelectAuthor={form.selectAuthor}
          planName={form.planName}
          setPlanName={form.setPlanName}
          setPlanId={form.setPlanId}
          planTier={form.planTier}
          setPlanTier={form.setPlanTier}
          authorError={form.formErrors.author}
          contentTypeId={form.contentTypeId}
          contentTypes={masterData.contentTypes}
          seriesName={form.seriesName}
          setSeriesName={form.setSeriesName}
          volNumber={form.volNumber}
          setVolNumber={form.setVolNumber}
          onChange={onPriceChange}
        />
        <RelationFormSection drafts={form.relations} selfIds={NO_IDS} />
        <CreatorSection form={form} masterData={masterData} />
        <TagSection form={form} />
      </CardContent>
    </Card>
  );
}
