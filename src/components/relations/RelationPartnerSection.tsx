import type { KeyboardEvent } from 'react';
import { TabChip } from '../common/TabChip';
import { RelationThumb } from './RelationThumb';
import { RelationLibraryPicker } from './RelationLibraryPicker';
import { RelationUrlFields } from './RelationUrlFields';
import type { RelationExclusions } from './RelationCandidateList';
import type { useRelationForm } from '../../hooks/relations/useRelationForm';
import type { RelationDialogMode } from '../../hooks/relations/relationForm';
import type { RelationValue } from '../../types/contentRelation';

interface Props {
  mode: RelationDialogMode;
  form: ReturnType<typeof useRelationForm>;
  exclusions: RelationExclusions;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
}

/** 編集・置き換えで「今の相手」を示すカード */
function CurrentPartner({ relation }: { relation: RelationValue }) {
  const { work, external } = relation;
  return (
    <div className='flex items-center gap-3 rounded-xl border border-dashed border-border-strong p-2'>
      <RelationThumb work={work} />
      <span className='flex min-w-0 flex-col'>
        <span className='truncate text-sm font-medium'>{work ? work.title : external.title}</span>
        <span className='truncate text-[11px] text-muted-foreground'>
          {work ? work.platformName : `未所持 · ${external.host}`}
        </span>
      </span>
    </div>
  );
}

/** ダイアログの「相手を決める」段。状態（追加 / 編集 / 置き換え）で中身が変わる */
export function RelationPartnerSection({ mode, form, exclusions, onKeyDown }: Props) {
  const { values, set, selectFromLibrary } = form;
  const urlFields = {
    title: values.title,
    url: values.url,
    onTitleChange: (title: string) => set('title', title),
    onUrlChange: (url: string) => set('url', url),
    onKeyDown
  };

  if (mode.type === 'edit') {
    return mode.relation.external ? (
      <RelationUrlFields {...urlFields} />
    ) : (
      <CurrentPartner relation={mode.relation} />
    );
  }

  if (mode.type === 'replace') {
    return (
      <>
        <CurrentPartner relation={mode.relation} />
        <RelationLibraryPicker
          selected={values.selected}
          exclusions={exclusions}
          onSelect={selectFromLibrary}
          matchUrl={mode.relation.external?.url}
        />
      </>
    );
  }

  return (
    <>
      <div
        role='tablist'
        className='grid grid-cols-2 gap-1 [&>button]:justify-center [&>button]:px-1 [&>button]:text-xs'
      >
        <TabChip
          label='ライブラリから選ぶ'
          active={values.source === 'library'}
          onSelect={() => set('source', 'library')}
        />
        <TabChip
          label='URL で登録（未所持）'
          active={values.source === 'url'}
          onSelect={() => set('source', 'url')}
        />
      </div>
      {values.source === 'library' ? (
        <RelationLibraryPicker
          selected={values.selected}
          exclusions={exclusions}
          onSelect={selectFromLibrary}
        />
      ) : (
        <RelationUrlFields {...urlFields} match={{ exclusions, onSelect: selectFromLibrary }} />
      )}
    </>
  );
}
