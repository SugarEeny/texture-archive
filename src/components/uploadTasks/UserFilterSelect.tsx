import { useEffect, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { api } from '../../services/api';
import type { ManagedUser } from '../../services/api/usersApi';
import { logger } from '../../utils/logger';

/** Radix の Select は value='' の項目を持てないので、「すべて」はこの印で表す */
const ALL = 'all';

interface Props {
  /** 選択中のユーザー id。undefined = すべて */
  value: string | undefined;
  onChange: (userId: string | undefined) => void;
}

/** admin 用の「ユーザー」絞り込み（すべて / 各ユーザー）。ユーザー一覧は開いたときに 1 回取る */
export function UserFilterSelect({ value, onChange }: Props) {
  const [users, setUsers] = useState<ManagedUser[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const list = await api.getUsers();
        if (!cancelled) setUsers(list);
      } catch (err) {
        logger.warn('uploadTasks', 'ユーザー一覧の取得に失敗しました', { error: String(err) });
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className='flex items-center gap-2'>
      <span className='text-xs text-muted-foreground'>ユーザー</span>
      <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? undefined : v)}>
        <SelectTrigger className='h-9 w-40 bg-card text-sm' aria-label='ユーザー'>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>すべて</SelectItem>
          {users.map((u) => (
            <SelectItem key={u.id} value={u.id}>
              {u.username}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
