import { Link } from 'lucide-react';

interface Props {
  aliases: string[];
}

/**
 * マスタ一覧の行（`MasterItem` の説明の下）に別名を1行で表示する。
 * 0件のときは何も描かない（行の高さを増やさない）。
 * 検索欄の絞り込みは別名に当てない（副次改善として見送り・実装計画参照）。
 */
export function AliasSummaryLine({ aliases }: Props) {
  if (aliases.length === 0) return null;

  const text = `別名: ${aliases.join(' / ')}`;

  return (
    <div className='flex items-center gap-1 text-xs text-muted-foreground' title={text}>
      <Link className='size-3 shrink-0' aria-hidden='true' />
      <span className='truncate'>{text}</span>
    </div>
  );
}
