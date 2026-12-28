import { useMemo } from 'react';
import type { MasterData, EntitySuggestionItem } from '../../services/api';
import type { CreatorEntry, CreatorPerson } from '../../hooks/useCreatorForm';
import { SectionHeading } from './SectionHeading';
import { CreatorCandidatePanel } from './CreatorCandidatePanel';
import { CreatorSelectedPanel } from './CreatorSelectedPanel';
import { PanelSliderLayout } from './PanelSliderLayout';

interface FormApi {
  creators: CreatorEntry[];
  /** 候補を「この作品形式での実績順」に並べるために使う */
  contentTypeId: string;
  newCreatorName: string;
  newCreatorRole: string;
  /** 手入力（Enter / 「+「〇〇」を追加」）。id はサーバ側の名前解決に委ねる */
  addCreatorByName: (name: string) => void;
  /** 候補から選んだとき。id を確定させて同名別人を区別する */
  addCreatorPerson: (person: CreatorPerson) => void;
  removeCreator: (index: number) => void;
  setNewCreatorName: (v: string) => void;
  setNewCreatorRole: (v: string) => void;
}

interface Props {
  form: FormApi;
  masterData: MasterData;
  isModified?: boolean;
  onReset?: () => void;
}

export function CreatorSection({ form, masterData, isModified, onReset }: Props) {
  // 手入力で追加された作者は id を持たないため候補から外せない（素通しでよい）
  const excludeIds = useMemo(
    () => new Set(form.creators.flatMap((c) => (c.id === null ? [] : [c.id]))),
    [form.creators]
  );

  /** モーダルで複数選んだとき。既存の1人追加をその人数ぶん呼ぶ（役割は form 側の現在値） */
  const addPeople = (people: EntitySuggestionItem[]) => {
    for (const person of people) form.addCreatorPerson(person);
  };

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading isModified={isModified} onReset={onReset}>
        クレジット
      </SectionHeading>
      <PanelSliderLayout
        rightLabel='選択済み'
        rightCount={form.creators.length}
        left={
          <CreatorCandidatePanel
            role={form.newCreatorRole}
            name={form.newCreatorName}
            onRoleChange={form.setNewCreatorRole}
            onNameChange={form.setNewCreatorName}
            onSelectEntity={form.addCreatorPerson}
            onSelectName={form.addCreatorByName}
            onSelectPeople={addPeople}
            creatorTypes={masterData.creatorTypes}
            contentTypeId={form.contentTypeId}
            excludeIds={excludeIds}
          />
        }
        right={
          <CreatorSelectedPanel
            creators={form.creators}
            creatorTypes={masterData.creatorTypes}
            onRemove={form.removeCreator}
          />
        }
      />
    </div>
  );
}
