import { PillButton } from './PillButton';
import type { FilterState } from '../../../../types/ui';

/** 欠番（削除 / 統合済み）の id は「適用中」列が受け持つので、ここはマスタの選択肢だけ */
export function FilterPlatformSection({
  platforms,
  draft,
  onToggle,
  isPlatformDisabled
}: {
  platforms: { id: string; name: string; type: 'purchase' | 'subscription' | 'social_media' }[];
  draft: FilterState;
  onToggle: <T>(key: keyof FilterState, value: T) => void;
  isPlatformDisabled: (type: 'purchase' | 'subscription' | 'social_media') => boolean;
}) {
  return (
    <section>
      <div className='flex flex-wrap gap-2'>
        {platforms.map((p) => (
          <PillButton
            key={p.id}
            selected={draft.platformIds.includes(Number(p.id))}
            disabled={isPlatformDisabled(p.type)}
            onClick={() => !isPlatformDisabled(p.type) && onToggle('platformIds', Number(p.id))}
          >
            {p.name}
          </PillButton>
        ))}
      </div>
    </section>
  );
}
