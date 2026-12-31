import { useState, type FormEvent } from 'react';
import { UserCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { changePassword } from '@/services/auth';
import { SettingsSection } from './SettingsSection';

const MIN_PASSWORD_LENGTH = 8;

/** ログインとパスワードの節。ログイン中のユーザーと、自分のパスワード変更 */
export function LoginSection() {
  const { user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const mismatch = confirm.length > 0 && next !== confirm;
  const canSubmit =
    current.length > 0 && next.length >= MIN_PASSWORD_LENGTH && next === confirm && !saving;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setDone(false);
    setSaving(true);
    try {
      await changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'パスワードの変更に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection id='login' title='ログインとパスワード' icon={UserCog} scope='account'>
      <div data-setting='ログイン中のユーザー'>
        <div className='text-muted-foreground'>ログイン中のユーザー</div>
        <div className='mt-1 font-medium'>
          {user?.username}
          <span className='ml-2 text-xs text-muted-foreground'>
            {user?.role === 'admin' ? '管理者' : '一般'}
          </span>
        </div>
      </div>

      {/* relative: 中の sr-only の欄を、この枠の中に留める */}
      <form data-setting='パスワードの変更' onSubmit={handleSubmit} className='relative space-y-3'>
        {/* パスワードの自動入力は、対になるユーザー名欄を探す。ここに無いと「設定を検索」へ入ってしまう */}
        <input
          type='text'
          autoComplete='username'
          value={user?.username ?? ''}
          readOnly
          tabIndex={-1}
          aria-hidden
          className='sr-only'
        />
        <div className='font-medium'>パスワードの変更</div>

        <div className='space-y-1.5'>
          <Label htmlFor='current-password'>現在のパスワード</Label>
          <Input
            id='current-password'
            type='password'
            autoComplete='current-password'
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </div>

        <div className='space-y-1.5'>
          <Label htmlFor='new-password'>新しいパスワード</Label>
          <Input
            id='new-password'
            type='password'
            autoComplete='new-password'
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <p className='text-xs text-muted-foreground'>{MIN_PASSWORD_LENGTH}文字以上</p>
        </div>

        <div className='space-y-1.5'>
          <Label htmlFor='confirm-password'>新しいパスワード（確認）</Label>
          <Input
            id='confirm-password'
            type='password'
            autoComplete='new-password'
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          {mismatch && <p className='text-xs text-destructive'>パスワードが一致しません</p>}
        </div>

        {error && <p className='text-xs text-destructive'>{error}</p>}
        {done && (
          <p className='text-xs text-muted-foreground'>
            パスワードを変更しました。他の端末のログインは無効になりました。
          </p>
        )}

        <Button type='submit' disabled={!canSubmit}>
          変更する
        </Button>
      </form>
    </SettingsSection>
  );
}
