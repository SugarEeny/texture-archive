import { NavAccordion, NavRootButton } from '../common/NavAccordion';
import type { SettingsCategory } from './settingsNavigation';

interface Props {
  categories: SettingsCategory[];
  openIds: ReadonlySet<string>;
  /** 今開いている項目。見た目では示さず、読み上げにだけ伝える */
  currentEntryId: string;
  onToggle: (categoryId: string) => void;
  onSelect: (entryId: string) => void;
}

/**
 * 設定のナビ。サイドバーと同じく見出しを押すと開閉し、中の項目を押すとその場所が開く。
 * 項目が 1 つしかないカテゴリは、開閉せずに直接開く。
 */
export function SettingsNav({ categories, openIds, currentEntryId, onToggle, onSelect }: Props) {
  return (
    <nav aria-label='設定の項目' className='pb-2'>
      {categories.map((c) =>
        c.entries.length === 1 ? (
          <NavRootButton
            key={c.id}
            icon={c.icon}
            label={c.label}
            aria-current={c.entries[0].id === currentEntryId || undefined}
            onClick={() => onSelect(c.entries[0].id)}
          />
        ) : (
          <NavAccordion
            key={c.id}
            panelId={`settings-nav-${c.id}`}
            icon={c.icon}
            label={c.label}
            open={openIds.has(c.id)}
            onToggle={() => onToggle(c.id)}
          >
            {c.entries.map((e) => (
              <button
                key={e.id}
                type='button'
                aria-current={e.id === currentEntryId || undefined}
                onClick={() => onSelect(e.id)}
                className='mx-2 my-0.5 block w-[calc(100%-1rem)] truncate rounded-xl px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground max-md:py-2.5'
              >
                {e.label}
              </button>
            ))}
          </NavAccordion>
        )
      )}
    </nav>
  );
}
