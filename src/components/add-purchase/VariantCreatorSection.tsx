import { useState, useEffect, useMemo } from 'react';
import type { MasterData, EntitySuggestionItem } from '../../services/api';
import { isDuplicateCreator, type CreatorPerson } from '../../hooks/useCreatorForm';
import type { FileSlot } from '../../utils/fileUtils';
import { CreatorCandidatePanel } from './CreatorCandidatePanel';
import { CreatorSelectedPanel } from './CreatorSelectedPanel';
import { PanelSliderLayout } from './PanelSliderLayout';
import { SectionHeading } from './SectionHeading';

interface Props {
  slot: FileSlot;
  masterData: MasterData;
  onUpdate: (id: string, changes: Partial<FileSlot>) => void;
  isModified?: boolean;
  onReset?: () => void;
}

export function VariantCreatorSection({ slot, masterData, onUpdate, isModified, onReset }: Props) {
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const creators = slot.creators ?? [];

  useEffect(() => {
    if (masterData.creatorTypes.length > 0 && !newRole) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- マスタデータ到着後の既定ロール初期化
      setNewRole(masterData.creatorTypes[0].id);
    }
  }, [masterData.creatorTypes, newRole]);

  // 手入力で追加された作者は id を持たないため候補から外せない（素通しでよい）
  const excludeIds = useMemo(
    () => new Set((slot.creators ?? []).flatMap((c) => (c.id === null ? [] : [c.id]))),
    [slot.creators]
  );

  /** 重複判定はメイン（useCreatorForm）と同じ規則: id 同士なら id、片方でも手入力なら name */
  const append = (id: number | null, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || !newRole) return;
    const candidate = { id, name: trimmed, roleId: newRole };
    if (isDuplicateCreator(creators, candidate)) return;
    onUpdate(slot.id, { creators: [...creators, candidate] });
    setNewName('');
  };

  /** 手入力のまま確定したとき。id はサーバ側の名前解決に委ねる */
  const handleSelect = (name: string) => {
    append(null, name);
  };

  /** 候補から選んだとき。id を確定させて同名別人を区別する */
  const handleSelectPerson = (person: CreatorPerson) => {
    append(person.id, person.name);
  };

  /**
   * モーダルで複数選んだとき。1回の onUpdate にまとめる
   * （append を人数ぶん呼ぶと、同じ slot.creators を基点にするため最後の1人しか残らない）
   */
  const handleSelectPeople = (people: EntitySuggestionItem[]) => {
    if (!newRole) return;
    const added: typeof creators = [];
    for (const person of people) {
      const candidate = { id: person.id, name: person.name.trim(), roleId: newRole };
      if (!candidate.name) continue;
      if (isDuplicateCreator([...creators, ...added], candidate)) continue;
      added.push(candidate);
    }
    if (added.length === 0) return;
    onUpdate(slot.id, { creators: [...creators, ...added] });
    setNewName('');
  };

  const handleRemove = (index: number) => {
    onUpdate(slot.id, { creators: creators.filter((_, i) => i !== index) });
  };

  return (
    <div className='py-5 space-y-4'>
      <SectionHeading isModified={isModified} onReset={onReset}>
        クレジット
      </SectionHeading>
      <PanelSliderLayout
        rightLabel='選択済み'
        rightCount={creators.length}
        left={
          <CreatorCandidatePanel
            role={newRole}
            name={newName}
            onRoleChange={setNewRole}
            onNameChange={setNewName}
            onSelectEntity={handleSelectPerson}
            onSelectName={handleSelect}
            onSelectPeople={handleSelectPeople}
            creatorTypes={masterData.creatorTypes}
            contentTypeId={slot.contentTypeId}
            excludeIds={excludeIds}
          />
        }
        right={
          <CreatorSelectedPanel
            creators={creators}
            creatorTypes={masterData.creatorTypes}
            onRemove={handleRemove}
          />
        }
      />
    </div>
  );
}
