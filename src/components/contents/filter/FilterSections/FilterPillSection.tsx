import { PillButton } from './PillButton';

export function FilterPillSection({
  items,
  selectedIds,
  onToggle
}: {
  items: { id: string; name: string }[];
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <section>
      <div className='flex flex-wrap gap-2'>
        {items.map((item) => (
          <PillButton
            key={item.id}
            selected={selectedIds.includes(item.id)}
            onClick={() => onToggle(item.id)}
          >
            {item.name}
          </PillButton>
        ))}
      </div>
    </section>
  );
}
