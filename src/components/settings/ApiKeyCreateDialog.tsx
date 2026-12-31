import { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { UnifiedModal } from '../UnifiedModal';
import { ModalScrollLayout } from '../common/ModalScrollLayout';
import { SCOPE_GROUPS, SCOPE_PRESETS } from './apiKeyScopes';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** サーバーが返す「このアカウントで付けられるスコープ」。role の判定は複製しない */
  grantableScopes: string[];
  onSubmit: (input: { name: string; scopes: string[]; expiresInDays?: number }) => Promise<void>;
}

const EXPIRY_OPTIONS: { label: string; days?: number }[] = [
  { label: '無期限' },
  { label: '30日', days: 30 },
  { label: '90日', days: 90 },
  { label: '1年', days: 365 }
];

export function ApiKeyCreateDialog({ open, onOpenChange, grantableScopes, onSubmit }: Props) {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [expiresInDays, setExpiresInDays] = useState<number | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const grantable = useMemo(() => new Set(grantableScopes), [grantableScopes]);

  const toggle = useCallback((id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
  }, []);

  // プリセットに付与できないスコープが混ざる場合は落とす（role により選べる範囲が違う）
  const applyPreset = useCallback(
    (scopes: string[]) => setSelected(scopes.filter((s) => grantable.has(s))),
    [grantable]
  );

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), scopes: selected, expiresInDays });
      setName('');
      setSelected([]);
      setExpiresInDays(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'API キーの発行に失敗しました');
    } finally {
      setSubmitting(false);
    }
  }, [name, selected, expiresInDays, onSubmit]);

  const canSubmit = name.trim().length > 0 && selected.length > 0 && !submitting;

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='flex max-h-[85vh] w-full flex-col sm:max-w-lg'
    >
      <ModalScrollLayout
        footer={
          <div className='flex flex-col gap-2'>
            {error && <p className='text-xs text-destructive'>{error}</p>}

            <div className='flex justify-end gap-2'>
              <Button variant='outline' onClick={() => onOpenChange(false)} disabled={submitting}>
                キャンセル
              </Button>
              <Button onClick={handleSubmit} disabled={!canSubmit}>
                発行する
              </Button>
            </div>
          </div>
        }
      >
        <div className='space-y-4'>
          <div>
            <h2 className='text-lg font-semibold'>API キーを発行</h2>
            <p className='mt-1 text-xs text-muted-foreground'>
              このキーでできることを選びます。キーの権限はあなた自身の権限を超えられません。
            </p>
          </div>

          <div className='space-y-1.5'>
            <label className='text-sm font-medium' htmlFor='api-key-name'>
              名前
            </label>
            <Input
              id='api-key-name'
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='リビングのフォトフレーム'
            />
          </div>

          <div className='space-y-1.5'>
            <div className='text-sm font-medium'>用途から選ぶ</div>
            <div className='flex flex-wrap gap-2'>
              {SCOPE_PRESETS.map((p) => (
                <Button
                  key={p.id}
                  type='button'
                  variant='outline'
                  size='sm'
                  title={p.description}
                  onClick={() => applyPreset(p.scopes)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </div>

          <div className='space-y-3'>
            <div className='text-sm font-medium'>できること</div>
            {SCOPE_GROUPS.map((group) => {
              const visible = group.scopes.filter((s) => grantable.has(s.id));
              if (visible.length === 0) return null;
              return (
                <div key={group.label} className='space-y-1.5'>
                  <div className='text-xs text-muted-foreground'>{group.label}</div>
                  {visible.map((s) => (
                    <label key={s.id} className='flex items-start gap-2.5 text-sm'>
                      <Checkbox
                        className='mt-0.5'
                        checked={selected.includes(s.id)}
                        onCheckedChange={() => toggle(s.id)}
                        aria-label={s.label}
                      />
                      <span className='min-w-0'>
                        <span className='font-medium'>{s.label}</span>
                        <span className='block text-xs text-muted-foreground'>{s.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              );
            })}
          </div>

          <div className='space-y-1.5'>
            <div className='text-sm font-medium'>有効期限</div>
            <div className='flex flex-wrap gap-2'>
              {EXPIRY_OPTIONS.map((o) => (
                <Button
                  key={o.label}
                  type='button'
                  size='sm'
                  variant={expiresInDays === o.days ? 'default' : 'outline'}
                  onClick={() => setExpiresInDays(o.days)}
                >
                  {o.label}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </ModalScrollLayout>
    </UnifiedModal>
  );
}
