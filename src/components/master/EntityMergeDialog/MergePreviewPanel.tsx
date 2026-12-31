import {
  MERGE_KIND_TEXT,
  mergeAliasBecomesLine,
  mergeContractsLine,
  mergeDomainsLine,
  mergeFavoritesLine,
  mergeInboxDroppedLine,
  mergeInboxRowsLine,
  mergeLinksLine,
  mergePlansLine
} from '@/utils/entityMerge';
import { useRevealOnChange } from '@/hooks/useRevealOnChange';
import type { useEntityMergeDialog } from '@/hooks/useEntityMergeDialog';

type Props = Pick<ReturnType<typeof useEntityMergeDialog>, 'kind' | 'preview'>;

/**
 * 統合の下見パネル。動く件数（作品 / お気に入り / リンク / 購読プラン）と、
 * 消える側の名前が別名になる旨を表示する。下見が無ければ何も出さない。
 *
 * `counts.links` / `counts.plans` が undefined の種別（Series は両方・Publisher は
 * plans）ではその行を出さない。409 等のエラー文言はここでは出さない（呼び出し側の役割）。
 */
export function MergePreviewPanel({ kind, preview }: Props) {
  const ref = useRevealOnChange<HTMLDivElement>(preview);
  if (preview === null) return null;

  const { counts } = preview;

  return (
    <div ref={ref} className='space-y-1 rounded-lg border border-border bg-muted p-3 text-sm'>
      <p>{MERGE_KIND_TEXT[kind].contentsLine(counts.contents)}</p>
      {counts.favorites !== undefined && <p>{mergeFavoritesLine(counts.favorites)}</p>}
      {counts.contracts !== undefined && <p>{mergeContractsLine(counts.contracts)}</p>}
      {counts.domains !== undefined && <p>{mergeDomainsLine(counts.domains)}</p>}
      {counts.inboxRows !== undefined && <p>{mergeInboxRowsLine(counts.inboxRows)}</p>}
      {counts.inboxDropped !== undefined && <p>{mergeInboxDroppedLine(counts.inboxDropped)}</p>}
      {counts.links !== undefined && <p>{mergeLinksLine(counts.links)}</p>}
      {counts.plans !== undefined && <p>{mergePlansLine(counts.plans)}</p>}
      {preview.newAliases.map((aliasName) => (
        <p key={aliasName} className='text-xs text-muted-foreground'>
          {mergeAliasBecomesLine(aliasName, preview.finalName)}
        </p>
      ))}
    </div>
  );
}
