import { RELATION_ROLES } from '../../../server/helpers/contentRelations/roles';
import type { RelationRole } from '../../types/contentRelation';
import { relationRoleLabel } from '../../utils/contentRelationDisplay';
import { cn } from '@/lib/utils';

interface Props {
  value: RelationRole;
  onChange: (role: RelationRole) => void;
}

export function RelationRoleChips({ value, onChange }: Props) {
  return (
    <fieldset>
      <legend className='mb-2 text-xs font-bold'>相手はこの作品の</legend>
      <div className='flex flex-wrap gap-1.5'>
        {RELATION_ROLES.map((role) => (
          <button
            key={role}
            type='button'
            aria-pressed={role === value}
            onClick={() => onChange(role)}
            className={cn(
              'h-9 rounded-lg border px-3 text-sm transition-colors',
              role === value
                ? 'border-transparent bg-primary-soft text-primary'
                : 'border-border hover:bg-accent'
            )}
          >
            {relationRoleLabel(role)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
