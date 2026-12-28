import { useMemo } from 'react';
import { PillButton } from './PillButton';
import { useContentLists } from '../../../../hooks/useContentLists';

interface Props {
  /** 選択中のリスト id。null = 絞り込みなし */
  value: number | null;
  onChange: (next: number | null) => void;
}

/**
 * マイリスト絞り込み。**単一選択**（同じものを押すと解除）。
 *
 * お気に入りは isSystem なので先頭に並ぶ（サーバーの GET が順序を保証している）。
 * 他ユーザーの共有リストも絞り込み対象にできる（閲覧はできる）ため、作成者名を添えて末尾に出す。
 *
 * URL に残っている id が削除済み / 閲覧不可だった場合は、フィルタータブ上部の「適用中」列が
 * 欠番チップで明示する（無言で消すと「絞り込んでいないのに 0 件」の原因が分からなくなる）。
 */
export function FilterContentListSection({ value, onChange }: Props) {
  const { lists } = useContentLists();

  const ordered = useMemo(
    () => [...lists.filter((l) => l.isOwner), ...lists.filter((l) => !l.isOwner)],
    [lists]
  );

  return (
    <section>
      <div className='flex flex-wrap gap-2'>
        {ordered.map((list) => (
          <PillButton
            key={list.id}
            selected={value === list.id}
            onClick={() => onChange(value === list.id ? null : list.id)}
          >
            {list.isOwner ? list.name : `${list.name}（${list.ownerName}）`}
          </PillButton>
        ))}
      </div>
    </section>
  );
}
