import { useEffect, useState } from 'react';
import { DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { UnifiedModal } from '../UnifiedModal';
import { ViewIconPicker } from '../Sidebar/ViewIconPicker';
import { DEFAULT_VIEW_ICON } from '../../utils/viewIcons';
import { isImeKeyEvent } from '../../utils/imeGuard';
import { createDashboard, patchDashboardMeta } from '../../utils/dashboardsStore';
import { logger } from '../../utils/logger';
import { afterModalRewind } from '../../utils/modalHistoryStack';
import type { DashboardSummary } from '../../types/dashboard';

/** サーバー側 createDashboardSchema の name 上限と合わせる */
const MAX_NAME_LENGTH = 50;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 未指定 = 新規作成 */
  dashboard?: DashboardSummary;
  /** 作成できたときだけ、採番された ID を渡す（呼び出し側が遷移する） */
  onCreated?: (id: string) => void;
}

/**
 * ダッシュボードの作成 / リネーム兼用ダイアログ。名前・アイコン・公開設定だけを扱う。
 *
 * **キャンバス設定（列数・表示モード）はここに入れない**: 何も置いていない段階で列数を
 * 選ばせても判断材料が無い。開いてから編集ドロワーで調整する。
 *
 * **EntityFormDialog を使っていない**: あちらの FieldDef DSL には真偽値スイッチも
 * lucide プリセットのアイコン選択も無く（iconPicker は出版社ロゴのファイル選択）、
 * 失敗時にダイアログを開いたままエラーを出す口も無い。同じ構成（名前 + ViewIconPicker +
 * 公開スイッチ）の先例である ContentListEditDialogHost / ViewEditDialog に合わせる。
 *
 * 描画するのは DashboardsSection（サイドバーは仮想化されず常時マウント）なので、
 * メニュー項目から開いてもモーダルごと消えない（CustomViewsSection + ViewEditDialog と同型）。
 */
export function DashboardFormDialog({ open, onOpenChange, dashboard, onCreated }: Props) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(DEFAULT_VIEW_ICON);
  const [isPublic, setIsPublic] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 開いた時だけ入力を初期化する（閉じている間は触らないので消えかけの中身がちらつかない）
  useEffect(() => {
    if (!open) return;
    setName(dashboard?.name ?? '');
    setIcon(dashboard?.icon || DEFAULT_VIEW_ICON);
    setIsPublic(dashboard?.isPublic ?? false);
    setError(null);
  }, [open, dashboard]);

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0 && trimmed.length <= MAX_NAME_LENGTH && !isSubmitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);
    try {
      if (dashboard) {
        // patchDashboardMeta は失敗を投げず楽観更新を巻き戻すだけなので、ここでは成功扱い
        await patchDashboardMeta(dashboard.id, { name: trimmed, icon, isPublic });
      } else {
        const created = await createDashboard({ name: trimmed, icon, isPublic });
        // 閉じる → ダイアログの履歴を巻き戻した後に遷移する（先に遷移すると巻き戻しが遷移先を打ち消す）
        onOpenChange(false);
        afterModalRewind(() => onCreated?.(created.id));
        return;
      }
      onOpenChange(false);
    } catch (e) {
      logger.error('DashboardFormDialog', 'ダッシュボードの保存に失敗しました', e);
      setError('ダッシュボードの作成に失敗しました');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full space-y-4 p-6 sm:max-w-sm'
    >
      <DialogHeader>
        <DialogTitle>{dashboard ? 'ダッシュボードを編集' : '新しいダッシュボード'}</DialogTitle>
      </DialogHeader>
      <ViewIconPicker value={icon} onChange={setIcon} />
      <div className='py-2'>
        <Input
          aria-label='ダッシュボード名'
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !isImeKeyEvent(e)) void handleSubmit();
          }}
          autoFocus
        />
      </div>
      <label className='flex items-center justify-between gap-3 text-sm'>
        <span>
          <span className='block'>他のユーザーに公開する</span>
          <span className='block text-xs text-muted-foreground'>
            公開すると他のユーザーも中身を見られます（編集はできません）
          </span>
        </span>
        <Switch checked={isPublic} onCheckedChange={setIsPublic} />
      </label>
      {error && <p className='text-sm text-destructive'>{error}</p>}
      <DialogFooter>
        <Button variant='outline' onClick={() => onOpenChange(false)}>
          キャンセル
        </Button>
        <Button onClick={() => void handleSubmit()} disabled={!canSubmit}>
          {dashboard ? '保存' : '作成'}
        </Button>
      </DialogFooter>
    </UnifiedModal>
  );
}
