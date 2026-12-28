import { useCallback, useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  createApiKey,
  getApiKeys,
  revokeApiKey,
  type ApiKeySummary,
  type CreateApiKeyInput
} from '@/services/api/apiKeysApi';
import { scopeLabel } from './apiKeyScopes';
import { ApiKeyCreateDialog } from './ApiKeyCreateDialog';
import { ApiKeyRevealDialog } from './ApiKeyRevealDialog';
import { SettingsSection } from './SettingsSection';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric' });

const isExpired = (key: ApiKeySummary) =>
  key.expiresAt !== null && new Date(key.expiresAt).getTime() <= Date.now();

/**
 * API キーの一覧と発行・失効（SessionsPanel と同型）。
 *
 * 一覧にはトークン本体が無い（サーバーがハッシュしか持たない）ので、
 * 識別は名前と先頭部分（prefix）で行う。
 */
export function ApiKeysPanel() {
  const [keys, setKeys] = useState<ApiKeySummary[] | null>(null);
  const [grantableScopes, setGrantableScopes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await getApiKeys();
      setKeys(res.keys);
      setGrantableScopes(res.grantableScopes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'API キーの取得に失敗しました');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = useCallback(
    async (input: CreateApiKeyInput) => {
      const created = await createApiKey(input);
      setCreateOpen(false);
      // 生トークンはこの1回しか受け取れないので、閉じる前に必ず見せる
      setIssuedToken(created.token);
      await load();
    },
    [load]
  );

  const handleRevoke = useCallback(
    async (id: string) => {
      setBusyId(id);
      setError(null);
      try {
        await revokeApiKey(id);
        await load();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'API キーの失効に失敗しました');
      } finally {
        setBusyId(null);
      }
    },
    [load]
  );

  return (
    <SettingsSection
      id='api-keys'
      title='API キー'
      icon={KeyRound}
      scope='account'
      single
      description='ブラウザ以外のクライアント（フォトフレーム・Chrome 拡張など）から接続するための鍵です。キーごとにできることを絞れます。'
      action={
        <Button size='sm' onClick={() => setCreateOpen(true)}>
          発行
        </Button>
      }
    >
      {error && <p className='text-xs text-destructive'>{error}</p>}

      {keys === null && <p className='text-muted-foreground'>読み込み中…</p>}
      {keys?.length === 0 && <p className='text-muted-foreground'>API キーがありません。</p>}

      <ul className='space-y-2'>
        {keys?.map((k) => (
          <li key={k.id} className='rounded-lg border border-border px-3 py-2'>
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0'>
                <div className='flex items-center gap-2'>
                  <span className='truncate font-medium'>{k.name}</span>
                  {isExpired(k) && (
                    <Badge variant='secondary' className='font-normal'>
                      期限切れ
                    </Badge>
                  )}
                </div>
                <div className='mt-0.5 font-mono text-xs text-muted-foreground'>{k.prefix}…</div>
              </div>
              <Button
                variant='ghost'
                size='sm'
                disabled={busyId === k.id}
                onClick={() => handleRevoke(k.id)}
              >
                失効させる
              </Button>
            </div>

            <div className='mt-2 flex flex-wrap gap-1'>
              {k.scopes.map((s) => (
                <Badge key={s} variant='secondary' className='font-normal'>
                  {scopeLabel(s)}
                </Badge>
              ))}
            </div>

            <div className='mt-1.5 text-xs text-muted-foreground'>
              作成 {formatDate(k.createdAt)}
              {k.expiresAt && ` ・ 期限 ${formatDate(k.expiresAt)}`}
              {` ・ 最終利用 ${k.lastUsedAt ? formatDate(k.lastUsedAt) : 'なし'}`}
            </div>
          </li>
        ))}
      </ul>

      <ApiKeyCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        grantableScopes={grantableScopes}
        onSubmit={handleCreate}
      />
      <ApiKeyRevealDialog
        open={issuedToken !== null}
        token={issuedToken}
        onClose={() => setIssuedToken(null)}
      />
    </SettingsSection>
  );
}
