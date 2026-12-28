import { useState, type FormEvent } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

const MIN_PASSWORD_LENGTH = 8;

/**
 * 初回セットアップ画面。users が0件のときだけ AuthGate から描画される（router には載せない）。
 * ワンタイムトークンの所持がサーバー管理者であることの証明なので、この画面が誰に見えても
 * 乗っ取りにはならない。
 */
export default function SetupPage() {
  const { completeSetup } = useAuth();
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit =
    token.trim().length > 0 &&
    username.trim().length > 0 &&
    password.length >= MIN_PASSWORD_LENGTH &&
    password === confirm &&
    !submitting;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await completeSetup({ token, username, password });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'セットアップに失敗しました');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className='min-h-screen flex items-center justify-center bg-background'>
      <Card className='w-full max-w-sm'>
        <CardHeader>
          <CardTitle className='text-center'>初期セットアップ</CardTitle>
        </CardHeader>
        <CardContent>
          <p className='mb-4 text-sm text-muted-foreground'>
            最初の管理者アカウントを作成します。セットアップトークンはサーバーの起動ログ、または{' '}
            <code>data/setup-token.txt</code> に表示されています。
          </p>
          <form onSubmit={handleSubmit} className='space-y-4'>
            <div className='space-y-1'>
              <Label htmlFor='setup-token'>セットアップトークン</Label>
              <Input
                id='setup-token'
                type='text'
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete='off'
                required
              />
            </div>
            <div className='space-y-1'>
              <Label htmlFor='setup-username'>ユーザー名</Label>
              <Input
                id='setup-username'
                type='text'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete='username'
                required
              />
            </div>
            <div className='space-y-1'>
              <Label htmlFor='setup-password'>パスワード</Label>
              <Input
                id='setup-password'
                type='password'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete='new-password'
                required
              />
              <p className='text-xs text-muted-foreground'>{MIN_PASSWORD_LENGTH}文字以上</p>
            </div>
            <div className='space-y-1'>
              <Label htmlFor='setup-confirm'>パスワード（確認）</Label>
              <Input
                id='setup-confirm'
                type='password'
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete='new-password'
                required
              />
              {mismatch && <p className='text-xs text-destructive'>パスワードが一致しません</p>}
            </div>
            {error && <p className='text-sm text-destructive'>{error}</p>}
            <Button type='submit' className='w-full' disabled={!canSubmit}>
              {submitting ? '作成中...' : '管理者アカウントを作成'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
