import { useId, type KeyboardEvent } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RelationCandidateList, type RelationExclusions } from './RelationCandidateList';
import { useRelationUrlMatches } from '../../hooks/relations/useRelationUrlMatches';
import type { RelationCandidate } from '../../hooks/relations/relationCandidate';
import { RELATION_TITLE_MAX } from '../../hooks/relations/relationForm';
import { normalizeLinkUrl } from '../../../server/helpers/urlDomain';

interface Props {
  title: string;
  url: string;
  onTitleChange: (title: string) => void;
  onUrlChange: (url: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  /** 一致した登録済みの作品を知らせて選ばせる。渡さなければ調べない（編集中は相手を変えない） */
  match?: {
    exclusions: RelationExclusions;
    onSelect: (candidate: RelationCandidate) => void;
  };
}

/** 未所持の相手を題名と URL で入れる欄 */
export function RelationUrlFields(props: Props) {
  const { title, url, onTitleChange, onUrlChange, onKeyDown, match } = props;
  const id = useId();
  const matches = useRelationUrlMatches(match ? url : '');
  const invalid = url.trim() !== '' && normalizeLinkUrl(url) === null;

  return (
    <div className='space-y-3'>
      <div className='space-y-1.5'>
        <Label htmlFor={`${id}-title`} className='text-xs font-bold'>
          題名
        </Label>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={RELATION_TITLE_MAX}
          onChange={(e) => onTitleChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor={`${id}-url`} className='text-xs font-bold'>
          URL
        </Label>
        <Input
          id={`${id}-url`}
          type='url'
          inputMode='url'
          value={url}
          aria-invalid={invalid}
          onChange={(e) => onUrlChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {invalid && (
          <p className='text-xs text-destructive'>URL は http(s) の URL で入力してください</p>
        )}
      </div>
      {match && matches.length > 0 && (
        <div className='space-y-1 rounded-xl border border-border p-2'>
          <p className='px-2 text-xs font-bold'>登録済みの作品があります</p>
          <div className='max-h-40 overflow-y-auto'>
            <RelationCandidateList
              candidates={matches}
              selectedId={null}
              exclusions={match.exclusions}
              onSelect={match.onSelect}
            />
          </div>
        </div>
      )}
    </div>
  );
}
