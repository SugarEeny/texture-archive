import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { UnifiedModal } from '@/components/UnifiedModal';
import { useMasterData } from '@/contexts/useMasterData';
import { logger } from '@/utils/logger';
import type { ManagedUser, UpdateUserInput } from '@/services/api';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: ManagedUser | null;
  onSubmit: (data: UpdateUserInput) => Promise<void>;
}

/**
 * 視聴制限の設定。EntityFormDialog の FieldDef DSL は複数選択・チェックボックスを
 * 持たないため、独自 UI 例外として UnifiedModal を直接使う（TagFormDialog と同じ扱い）。
 */
export function UserRestrictionDialog({ open, onOpenChange, target, onSubmit }: Props) {
  const { maturityRatings } = useMasterData();
  const [allowed, setAllowed] = useState<string[]>([]);
  const [allowUnrated, setAllowUnrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setAllowed(target.maturityAllows);
    setAllowUnrated(target.allowUnratedContent);
  }, [target]);

  const toggle = (id: string) => {
    setAllowed((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // 閉じるときにエラーも消す（開き直したときに前回の失敗が残らないように）
  const handleOpenChange = (next: boolean) => {
    if (!next) setError(null);
    onOpenChange(next);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ maturityAllows: allowed, allowUnratedContent: allowUnrated });
    } catch (e) {
      // 最後の管理者の 409 などの理由を、開いたままのダイアログの中に見せる。
      // onClick から呼ばれるので投げ直さない（unhandled rejection になる）。ダイアログは成功時にだけページが閉じる
      logger.error('UserRestrictionDialog', '視聴制限の保存に失敗しました', e);
      setError(e instanceof Error ? e.message : '保存に失敗しました');
    } finally {
      setSaving(false);
    }
  };

  const unrestricted = allowed.length === 0;

  return (
    <UnifiedModal
      closeOnBrowserBack
      open={open}
      onOpenChange={handleOpenChange}
      className='w-full max-w-sm p-6'
    >
      <h2 className='mb-1 text-base font-semibold'>視聴制限</h2>
      <p className='mb-4 text-sm text-muted-foreground'>
        {target?.username} が閲覧できるレーティングを選びます。
      </p>

      <div className='space-y-2'>
        {maturityRatings.map((r) => (
          <div key={r.id} className='flex items-center gap-2'>
            <Checkbox
              id={`mr-${r.id}`}
              checked={allowed.includes(r.id)}
              onCheckedChange={() => toggle(r.id)}
            />
            <Label htmlFor={`mr-${r.id}`} className='cursor-pointer font-normal'>
              {r.name}
            </Label>
          </div>
        ))}
      </div>

      <div className='mt-4 flex items-center gap-2'>
        <Checkbox
          id='allow-unrated'
          checked={allowUnrated}
          disabled={unrestricted}
          onCheckedChange={(v) => setAllowUnrated(v === true)}
        />
        <Label
          htmlFor='allow-unrated'
          className={`cursor-pointer font-normal ${unrestricted ? 'text-muted-foreground' : ''}`}
        >
          レーティング未設定の作品も見せる
        </Label>
      </div>

      <p className='mt-3 text-xs text-muted-foreground'>
        {unrestricted
          ? 'ひとつも選択していない場合は制限なし（すべて閲覧可）になります。'
          : '選んだレーティングの作品だけが一覧・検索・詳細に表示されます。'}
      </p>

      {error && (
        <p role='alert' className='mt-3 text-xs text-destructive'>
          {error}
        </p>
      )}

      <div className='mt-5 flex justify-end gap-2'>
        <Button variant='ghost' onClick={() => handleOpenChange(false)}>
          キャンセル
        </Button>
        <Button onClick={handleSave} disabled={saving}>
          保存する
        </Button>
      </div>
    </UnifiedModal>
  );
}
