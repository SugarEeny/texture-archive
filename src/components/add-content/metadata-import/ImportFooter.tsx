import { Button } from '@/components/ui/button';

interface Props {
  /** チェックが入っている「そのまま入る」カードの件数 */
  readyCount: number;
  /** 未決の「要確認」行の件数 */
  reviewCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * 取り込みダイアログのフッター。件数の文言は「今このまま進めたら何が起きるか」を1行で言い切る。
 * 要確認が保存のゲートではない（進めた先で保存時に別途弾かれる）ので、未決があっても進めは塞がない。
 * 狭い幅では文言とボタンを折り返す（折り返さないと文言が数文字幅まで潰れる）
 */
export function ImportFooter({ readyCount, reviewCount, onCancel, onConfirm }: Props) {
  return (
    <div className='flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3'>
      <p className='text-xs font-medium text-muted-foreground'>
        {readyCount} 項目を取り込む
        {reviewCount > 0 && ` · 要確認 ${reviewCount} 件は未決`}
      </p>
      <div className='ml-auto flex shrink-0 gap-2'>
        <Button type='button' variant='ghost' onClick={onCancel}>
          キャンセル
        </Button>
        <Button type='button' onClick={onConfirm}>
          この内容で進める
        </Button>
      </div>
    </div>
  );
}
