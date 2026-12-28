import { useState, useEffect, useCallback } from 'react';
import { List, Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { CompletionListRowEditor } from './CompletionListRowEditor';
import { SettingsSection } from './SettingsSection';
import { api } from '../../services/api';
import type { CompletionListConfig } from '../../types/ui';
import { logger } from '../../utils/logger';
import { CenteredSpinner } from '../common/CenteredSpinner';

function makeId() {
  return Math.random().toString(36).slice(2, 10);
}

const newList = (): CompletionListConfig => ({
  id: makeId(),
  name: '新しいリスト',
  relation: 'series',
  enabled: true,
  hideIfEmpty: true,
  showWhen: [],
  limit: 20
});

export function CompletionListsPanel() {
  const [lists, setLists] = useState<CompletionListConfig[] | null>(null);

  useEffect(() => {
    api
      .getCompletionListsConfig()
      .then(setLists)
      .catch(() => setLists([]));
  }, []);

  const save = useCallback((next: CompletionListConfig[]) => {
    setLists(next);
    api
      .updateCompletionListsConfig(next)
      .catch((e) => logger.error('CompletionListsPanel', '保存に失敗しました', { err: e }));
  }, []);

  if (lists === null) return <CenteredSpinner />;

  const handleChange = (index: number, updated: CompletionListConfig) => {
    const next = lists.map((l, i) => (i === index ? updated : l));
    save(next);
  };

  const handleDelete = (index: number) => {
    save(lists.filter((_, i) => i !== index));
  };

  const handleMove = (index: number, dir: -1 | 1) => {
    const next = [...lists];
    const swap = index + dir;
    if (swap < 0 || swap >= next.length) return;
    [next[index], next[swap]] = [next[swap], next[index]];
    save(next);
  };

  return (
    <SettingsSection
      id='completion-list'
      title='読了後に出す関連作品'
      icon={List}
      scope='server'
      single
      description='読了時に表示する関連作品リストを設定します。空欄のリストは自動で非表示になります。'
      action={
        <Button
          size='sm'
          variant='outline'
          onClick={() => save([...lists, newList()])}
          className='gap-1'
        >
          <Plus className='size-3.5' />
          リスト追加
        </Button>
      }
    >
      {lists.length === 0 ? (
        <p className='text-muted-foreground text-center py-8'>リストがありません</p>
      ) : (
        <div className='flex flex-col gap-2'>
          {lists.map((list, i) => (
            <CompletionListRowEditor
              key={list.id}
              list={list}
              index={i}
              total={lists.length}
              onChange={(updated) => handleChange(i, updated)}
              onDelete={() => handleDelete(i)}
              onMoveUp={() => handleMove(i, -1)}
              onMoveDown={() => handleMove(i, 1)}
            />
          ))}
        </div>
      )}
    </SettingsSection>
  );
}
