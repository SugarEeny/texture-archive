import { SelectItem } from '@/components/ui/select';
import { useSubscriptionPlansForAuthor } from '../../hooks/useSubscriptionPlansForAuthor';
import { ClearableSelect } from '../common/ClearableSelect';

interface Props {
  /** 作者が候補から確定していれば id。null の間は欄を無効にする */
  authorId: number | null;
  planId: number | null;
  onChange: (id: number | null) => void;
}

function Label() {
  return (
    <div className='flex min-h-5 items-center'>
      <span className='text-xs font-semibold leading-4'>プラン</span>
      <span className='ml-2 text-[11px] font-medium leading-[14px] text-muted-foreground'>
        任意
      </span>
    </div>
  );
}

function PlanSelect({ authorId, planId, onChange }: Props & { authorId: number }) {
  const { plans, loaded } = useSubscriptionPlansForAuthor(authorId, '');
  const active = plans.filter((p) => p.archivedAt === null);
  return (
    <>
      <ClearableSelect
        value={planId === null ? '' : String(planId)}
        onValueChange={(v) => onChange(Number(v))}
        onClear={() => onChange(null)}
        placeholder='プランなし'
        triggerAriaLabel='プラン'
        clearAriaLabel='プランの選択を解除'
        triggerClassName='w-full'
        contentClassName='z-[80]'
      >
        {active.map((p) => (
          <SelectItem key={p.id} value={String(p.id)}>
            {p.name}
          </SelectItem>
        ))}
      </ClearableSelect>
      {loaded && active.length === 0 && (
        <p className='text-xs font-medium text-muted-foreground'>この作者のプランはありません</p>
      )}
    </>
  );
}

/** サブスクのプラン欄（任意）。作者を一覧から確定するまで無効。新しいプランは編集画面で作る */
export function KindPlanField({ authorId, planId, onChange }: Props) {
  return (
    <div className='flex flex-col gap-2'>
      <Label />
      {authorId === null ? (
        <>
          <ClearableSelect
            value=''
            onValueChange={() => {}}
            onClear={() => {}}
            placeholder='プランなし'
            triggerAriaLabel='プラン'
            triggerClassName='w-full'
            contentClassName='z-[80]'
            disabled
          >
            {null}
          </ClearableSelect>
          <p className='text-xs font-medium text-muted-foreground'>
            作者を一覧から選ぶと、プランを付けられます。
          </p>
        </>
      ) : (
        <PlanSelect authorId={authorId} planId={planId} onChange={onChange} />
      )}
    </div>
  );
}
