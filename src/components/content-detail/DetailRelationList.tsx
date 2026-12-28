import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { RelationRow } from '../relations/RelationRow';
import { RelationActionsMenu, type RelationRowActions } from './RelationActionsMenu';
import type { ContentRelationDto } from '../../types/contentRelation';

interface Props {
  /** 「続きの作品」に出している 1 件を除いた一覧 */
  relations: ContentRelationDto[];
  /** 管理者にだけ渡す */
  actions?: RelationRowActions;
  onAdd?: () => void;
}

/** 関連タブ。カードで囲わず、行の罫線と上下の境界線で範囲を示す（design_system §7.7.2） */
export function DetailRelationList({ relations, actions, onAdd }: Props) {
  const navigate = useNavigate();

  return (
    <div className='space-y-3'>
      <ul className='divide-y divide-border border-y border-border'>
        {relations.map((relation) => (
          <li key={relation.id}>
            <RelationRow
              relation={relation}
              onOpenWork={(work) => navigate(`/contents/${work.id}`)}
              actions={actions && <RelationActionsMenu relation={relation} actions={actions} />}
            />
          </li>
        ))}
      </ul>
      {onAdd && (
        <Button variant='outline' size='sm' onClick={onAdd}>
          <Plus className='size-4' />
          関連付けを追加
        </Button>
      )}
    </div>
  );
}
