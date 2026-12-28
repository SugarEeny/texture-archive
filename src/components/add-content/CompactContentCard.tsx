/**
 * 記事タブ中の左列の作品カード（案 C）。通常のカードプレビューの代わりに、
 * サムネ 64px の小さな 1 行にして、下の挿入元に縦の余白を渡す
 */
export function CompactContentCard({
  title,
  thumbnailPreview,
  breakdown,
  variantCount
}: {
  title: string;
  thumbnailPreview: string;
  /** 「画像 24 枚 · 音声 3 本」。無ければ空文字（省略する） */
  breakdown: string;
  /** 本体のほかの差分の数 */
  variantCount: number;
}) {
  return (
    <div className='flex items-center gap-3 rounded-xl border border-border bg-card p-3'>
      {thumbnailPreview ? (
        <img
          src={thumbnailPreview}
          alt=''
          className='size-16 shrink-0 rounded-lg bg-muted object-cover'
        />
      ) : (
        <span className='size-16 shrink-0 rounded-lg bg-muted' aria-hidden='true' />
      )}
      <div className='flex min-w-0 flex-col gap-1'>
        <span className='truncate text-sm font-semibold'>{title.trim() || 'タイトル未入力'}</span>
        {breakdown && (
          <span className='text-xs font-medium text-muted-foreground'>{breakdown}</span>
        )}
        <span className='text-[11px] font-medium text-muted-foreground'>
          {variantCount > 0 ? `本体 + 差分 ${variantCount}` : '本体'}
        </span>
      </div>
    </div>
  );
}
