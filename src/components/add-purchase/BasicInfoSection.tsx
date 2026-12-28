import type { ReactNode } from 'react';
import type { MasterData } from '../../services/api';
import { SectionHeading } from './SectionHeading';
import { TitleLabelBlock } from './TitleLabelBlock';
import { ContentTypeMaturityBlock } from './ContentTypeMaturityBlock';
import { PlatformDateBlock } from './PlatformDateBlock';
import { ExternalRefBlock } from './ExternalRefBlock';
import { DescriptionField } from './DescriptionField';

interface FormApi {
  title: string;
  setTitle: (v: string) => void;
  contentTypeId: string;
  setContentTypeId: (v: string) => void;
  maturityRatingId: string;
  setMaturityRatingId: (v: string) => void;
  platformId: number | '';
  setPlatformId: (v: number | '') => void;
  releaseDate: string;
  setReleaseDate: (v: string) => void;
  externalId: string;
  setExternalId: (v: string) => void;
  url: string;
  setUrl: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  score: number | null;
  setScore: (v: number | null) => void;
  formErrors: Record<string, string>;
  setFormErrors: (
    updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>)
  ) => void;
}

interface Props {
  form: FormApi;
  masterData: MasterData;
  compatibleContentTypes: { id: string; name: string }[];
  /** アップロード済みで作品形式を変更できないとき（編集ページのみ渡す） */
  contentTypeLocked?: boolean;
  platformTypeFilter?: 'purchase' | 'subscription' | 'social_media';
  modifiedFields?: Set<string>;
  onResetField?: (field: string) => void;
  mainFileName?: string;
  /** タイトル欄の下に差し込む引き継ぎ候補。追加3画面だけが渡す */
  carryoverSlot?: ReactNode;
}

export function BasicInfoSection({
  form,
  masterData,
  compatibleContentTypes,
  contentTypeLocked,
  platformTypeFilter,
  modifiedFields,
  onResetField,
  mainFileName,
  carryoverSlot
}: Props) {
  return (
    <div className='py-5 space-y-4'>
      <SectionHeading>基本情報</SectionHeading>
      <TitleLabelBlock
        form={form}
        isModified={modifiedFields?.has('title')}
        onReset={() => onResetField?.('title')}
        mainFileName={mainFileName}
        carryoverSlot={carryoverSlot}
      />
      <ContentTypeMaturityBlock
        form={form}
        masterData={masterData}
        compatibleContentTypes={compatibleContentTypes}
        contentTypeLocked={contentTypeLocked}
        modifiedFields={modifiedFields}
        onResetField={onResetField}
      />
      <PlatformDateBlock
        form={form}
        masterData={masterData}
        platformTypeFilter={platformTypeFilter}
        modifiedFields={modifiedFields}
        onResetField={onResetField}
      />
      <ExternalRefBlock form={form} modifiedFields={modifiedFields} onResetField={onResetField} />
      <DescriptionField form={form} modifiedFields={modifiedFields} onResetField={onResetField} />
    </div>
  );
}
