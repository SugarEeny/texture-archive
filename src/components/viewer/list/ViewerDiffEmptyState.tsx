/**
 * 責務: ギャラリー「差分」タブの空状態（未計算 / 0 組の 2 種）
 * 利用元: ViewerDiffListBody（予定）
 * 依存: なし（表示のみ。計算・再計算の実行は呼び出し元が持つ）
 * 注意: デザイン出典: キャンバス A-1。形は design_system §7.8（アイコン 28px + 見出し + 説明の
 *       2 行 + ボタン 1 つ）。`canEdit`（admin のみ true）が false ならボタンを描かない
 *       （閲覧専用ユーザーは計算を起動できない）。`kind: 'none'` は「まだ調べていない」、
 *       `kind: 'empty'` は「調べたが 0 組だった」— 母集団が違うので見出し・説明・ボタンの
 *       ラベルを別に持つ（0 組を「未計算」と誤読させない）。
 */
import { Layers } from 'lucide-react';
import { Button } from '../../ui/button';

interface Props {
  kind: 'none' | 'empty';
  canEdit: boolean;
  onCompute: () => void;
  busy: boolean;
}

const CONTENT: Record<
  Props['kind'],
  {
    heading: string;
    description: string;
    /** canEdit=false のときの説明の言い換え。省略時は description をそのまま使う */
    descriptionReadOnly?: string;
    buttonLabel: string;
    buttonVariant: 'default' | 'ghost';
  }
> = {
  none: {
    heading: '未計算です',
    description: 'この作品とバリアントの差分はまだ調べていません。',
    descriptionReadOnly: 'まだ計算されていません。',
    buttonLabel: '今すぐ計算',
    buttonVariant: 'default'
  },
  empty: {
    heading: '差分グループはありません',
    description: '自動判定でも見つかりませんでした。',
    buttonLabel: '再計算',
    buttonVariant: 'ghost'
  }
};

export function ViewerDiffEmptyState({ kind, canEdit, onCompute, busy }: Props) {
  const c = CONTENT[kind];
  const description = canEdit ? c.description : (c.descriptionReadOnly ?? c.description);

  return (
    <div
      data-testid='diff-empty-state'
      className='flex flex-col items-center justify-center gap-3 px-6 py-12 text-center'
    >
      <Layers size={28} strokeWidth={1.5} className='text-muted-foreground' aria-hidden />
      <div className='space-y-1'>
        <p className='text-sm font-semibold'>{c.heading}</p>
        <p className='text-sm text-muted-foreground'>{description}</p>
      </div>
      {canEdit && (
        <Button type='button' variant={c.buttonVariant} onClick={onCompute} disabled={busy}>
          {c.buttonLabel}
        </Button>
      )}
    </div>
  );
}
