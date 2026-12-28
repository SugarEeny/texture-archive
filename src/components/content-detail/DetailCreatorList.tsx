import { useNavigate } from 'react-router-dom';
import { Users } from 'lucide-react';
import { Creator } from '../../types/ui';
import { PeopleAvatar } from '../people/PeopleAvatar';

interface DetailCreatorListProps {
  creators: Creator[];
}

/**
 * クレジット。作者・イラスト・声優などの役割ごとに人を出す（リファレンス DetailB の「関わった人」）。
 *
 * **列を決めず、幅なりに詰めて折り返す。** 3列固定のグリッドだと「作者」1人の作品でも
 * 3列ぶんの幅を使い、10人いる作品では縦に4段伸びていた。人の名前は長さがまちまちなので、
 * 中身の幅で並べたほうが密度が上がる。
 *
 * **狭い画面では一回り小さくする。** アバター 40→32px・名前 14→13px・間隔 20→12px。
 * 全幅レイアウトでは1行に入る人数がそのまま増える。
 * 判断はビューポートではなく置かれた箱の幅（`@container`）で行う。
 */
export function DetailCreatorList({ creators }: DetailCreatorListProps) {
  const navigate = useNavigate();
  if (creators.length === 0) return null;

  return (
    <div className='@container'>
      <h3 className='mb-4 flex items-center gap-2 text-base font-semibold'>
        <Users className='size-4 shrink-0 text-muted-foreground' />
        クレジット
      </h3>
      <div className='flex flex-wrap gap-x-3 gap-y-3 @md:gap-x-5 @md:gap-y-4'>
        {creators.map((c) => (
          <button
            key={`${c.id}-${c.roleId}`}
            type='button'
            onClick={() => navigate(`/creators/${c.id}`)}
            className='group flex min-w-0 max-w-full items-center gap-2 text-left @md:gap-2.5'
          >
            <PeopleAvatar
              kind='creator'
              id={c.id}
              name={c.name}
              // Creator 型に iconPath は無い（クレジット一覧 API が未対応）ため頭文字表示に留める
              iconPath={null}
              className='size-8 rounded-full border border-border text-xs @md:size-10 @md:text-sm'
            />
            <div className='flex min-w-0 flex-col'>
              <p className='truncate text-[10px] font-bold tracking-wider text-muted-foreground uppercase @md:text-[11px]'>
                {c.roleName}
              </p>
              <p className='truncate text-[13px] font-semibold group-hover:text-primary @md:text-sm'>
                {c.name}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
