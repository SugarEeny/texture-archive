import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { FORM_CARD, FORM_CARD_CONTENT } from '../common/formCardClasses';
import type { MasterData } from '../../services/api';
import type { useAddSocialMediaForm } from '../../hooks/useAddSocialMediaForm';
import { BasicInfoSection } from '../add-purchase/BasicInfoSection';
import { SocialMediaInfoSection } from './SocialMediaInfoSection';
import { CreatorSection } from '../add-purchase/CreatorSection';
import { TagSection } from '../add-purchase/TagSection';
import { RelationFormSection } from '../relations/RelationFormSection';

/** 追加する作品はまだ存在しないので、自分自身の除外は要らない */
const NO_IDS: number[] = [];

type FormState = Omit<ReturnType<typeof useAddSocialMediaForm>, 'setContentTypeId'> & {
  setContentTypeId: (v: string) => void;
};

interface Props {
  form: FormState;
  masterData: MasterData;
  compatibleContentTypes: { id: string; name: string }[];
  mainFileName?: string;
  /** タイトル欄の下に差し込む引き継ぎ候補。AddContentShell から渡る */
  carryoverSlot?: ReactNode;
}

export function MainSocialMediaForm({
  form,
  masterData,
  compatibleContentTypes,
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
          platformTypeFilter='social_media'
          mainFileName={mainFileName}
          carryoverSlot={carryoverSlot}
        />
        <SocialMediaInfoSection
          authorName={form.authorName}
          setAuthorName={form.setAuthorName}
          onSelectAuthor={form.selectAuthor}
          authorError={form.formErrors.author}
          seriesName={form.seriesName}
          setSeriesName={form.setSeriesName}
          volNumber={form.volNumber}
          setVolNumber={form.setVolNumber}
          contentTypeId={form.contentTypeId}
          contentTypes={masterData.contentTypes}
        />
        <RelationFormSection drafts={form.relations} selfIds={NO_IDS} />
        <CreatorSection form={form} masterData={masterData} />
        <TagSection form={form} />
      </CardContent>
    </Card>
  );
}
