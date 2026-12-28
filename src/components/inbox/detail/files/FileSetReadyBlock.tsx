import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RenderedFormatBox } from '@/components/common/RenderedFormatBox';
import { SquareThumb } from '@/components/common/SquareThumb';
import { DESTRUCTIVE_OUTLINE_CLASS } from '@/components/common/destructiveStyles';
import { api } from '@/services/api';
import type { FileSetPanelView } from '@/utils/collected/collectedFileSetView';
// server/helpers 配下は Prisma 非依存の型ファイルなので写さず import する（collectedFileSetView.ts と同じ理由）
import type { CollectedFileKind } from '../../../../../server/helpers/inbox/files/collectedFilesSchema';

interface Props {
  /** サムネの配信 URL を組むのに要る（`buildCollectedFileUrl`） */
  collectedId: number;
  /** images / text の別。view には持たせていない（U0 参照） */
  kind: CollectedFileKind;
  view: Extract<FileSetPanelView, { kind: 'ready' }>;
  /**
   * 押すと親へ通知するだけ。確認モーダルは呼び出し側が持つ（U-B2b）。
   * 省略するとボタンを出さない（種類ごとのブロックは見出しの右上に置く）
   */
  onDelete?: () => void;
}

/**
 * 右パネル「作品ファイル」節・完了状態のブロック（承認済みデザイン B-1）。
 *
 * 64px の先頭サムネ + 要約（「画像 40 枚・318.0 MB」）+ 完了日時 + 削除ボタン。
 * `lg` 未満はサムネ+要約の行とボタンの行を縦に積む（ボタンは行末・折り返さない）。
 *
 * **外枠（角丸+枠線）は持たない。** キャンバス（B1）では ready と並走注記が1つの箱を
 * 共有する構造のため、箱と divider は呼び出し側（`CollectedFilesSection`、U-B2b）が持つ。
 * ここは「箱の中身」の1行ぶんだけを描く。「新しい作品ファイルを受信中（揃うと入れ替わる）」の
 * 注記（並走）も `FileSetStatusRows` 側が持つ（ここでは描かない）
 */
export function FileSetReadyBlock({ collectedId, kind, view, onDelete }: Props) {
  // previewIndex が無い（detail の名前が未取得 / images 以外）なら従来どおり 0 枚目
  const previewIndex = view.previewIndex === undefined ? 0 : view.previewIndex;
  const src =
    kind === 'images' && view.hasPreview && previewIndex !== null
      ? api.buildCollectedFileUrl(collectedId, previewIndex)
      : undefined;
  const formatLabel = kind === 'images' && previewIndex === null ? view.formatLabel : null;

  return (
    <div className='flex flex-col gap-3 p-3.5 lg:flex-row lg:items-center lg:gap-3.5'>
      <div className='flex min-w-0 flex-1 items-center gap-3'>
        {formatLabel ? (
          <RenderedFormatBox label={formatLabel} className='size-16 shrink-0 rounded-lg' />
        ) : (
          <SquareThumb
            src={src}
            alt={view.summaryLabel}
            contentTypeId={kind === 'text' ? 'novel' : undefined}
            iconSize={24}
            className='size-16 shrink-0 rounded-lg'
          />
        )}
        <div className='min-w-0 flex-1'>
          <p className='truncate text-sm font-semibold'>{view.summaryLabel}</p>
          <p className='mt-0.5 text-xs tabular-nums text-muted-foreground'>
            {view.completedAtLabel}
          </p>
        </div>
      </div>
      {onDelete && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => onDelete()}
          className={`self-end whitespace-nowrap lg:self-auto ${DESTRUCTIVE_OUTLINE_CLASS}`}
        >
          <Trash2 size={14} />
          削除
        </Button>
      )}
    </div>
  );
}
