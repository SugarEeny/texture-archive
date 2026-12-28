import { useCallback, useEffect, useState } from 'react';
import { MonitorSmartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getSessions, revokeSession, type SessionSummary } from '@/services/auth';
import { SettingsSection } from './SettingsSection';

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('ja-JP', {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

/** UA 文字列は長いので、判別に足りる程度へ縮める */
const shortenUserAgent = (ua: string | null) => {
  if (!ua) return '不明な端末';
  const m = ua.match(/(Edg|OPR|Chrome|Firefox|Safari)\/[\d.]+/);
  const browser = m ? m[0].split('/')[0] : null;
  const platform = /iPhone|iPad|Android|Macintosh|Windows|Linux/.exec(ua)?.[0] ?? null;
  if (browser && platform) return `${browser}（${platform}）`;
  return ua.length > 40 ? `${ua.slice(0, 40)}…` : ua;
};

/** ログイン中の端末一覧と個別失効。失効は Session 行の削除で即時反映される */
export function SessionsPanel() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSessions(await getSessions());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'セッション一覧の取得に失敗しました');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRevoke = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await revokeSession(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'セッションの失効に失敗しました');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SettingsSection
      id='sessions'
      title='ログイン中の端末'
      icon={MonitorSmartphone}
      scope='account'
      single
      description='身に覚えのない端末があればログアウトさせてください。現在の端末は、サイドバーのログアウトから終了します。'
    >
      {error && <p className='text-xs text-destructive'>{error}</p>}

      {sessions === null && <p className='text-muted-foreground'>読み込み中…</p>}

      {sessions?.length === 0 && <p className='text-muted-foreground'>セッションがありません。</p>}

      <ul className='space-y-2'>
        {sessions?.map((s) => (
          <li
            key={s.id}
            className='flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2'
          >
            <div className='min-w-0'>
              <div className='flex items-center gap-2'>
                <span className='truncate font-medium'>{shortenUserAgent(s.userAgent)}</span>
                {s.current && (
                  <Badge variant='secondary' className='font-normal'>
                    現在の端末
                  </Badge>
                )}
              </div>
              <div className='mt-0.5 text-xs text-muted-foreground'>
                最終アクセス {formatDateTime(s.lastAccessedAt)}
                {s.ip && ` ・ ${s.ip}`}
              </div>
            </div>
            {!s.current && (
              <Button
                variant='ghost'
                size='sm'
                disabled={busyId === s.id}
                onClick={() => handleRevoke(s.id)}
              >
                ログアウトさせる
              </Button>
            )}
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}
