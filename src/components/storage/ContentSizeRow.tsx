import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { formatSize } from '../../utils/fileUtils';
import { formatPercent, toPercent } from '../../utils/storageUsage';
import { MAIN_FALLBACK_LABEL, variantFallbackLabel } from '../../utils/variantDisplay';
import type { ContentUsage } from '../../services/api/storageApi';

interface ContentSizeRowProps {
  usage: ContentUsage;
  /** 一覧内の最大容量。バー幅を相対表示するため */
  maxBytes: number;
}

/** 作品 1 件。バリアントを持つ場合だけ折りたたみで内訳を出す */
export function ContentSizeRow({ usage, maxBytes }: ContentSizeRowProps) {
  const [expanded, setExpanded] = useState(false);
  const hasVariants = usage.variants.length > 0;

  return (
    <li className='border-b border-border last:border-b-0'>
      <div className='flex items-center gap-3 py-2'>
        {hasVariants ? (
          <button
            type='button'
            onClick={() => setExpanded((prev) => !prev)}
            className='flex shrink-0 items-center gap-1 rounded-sm px-1 py-0.5 text-xs text-muted-foreground hover:bg-accent'
            aria-expanded={expanded}
          >
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {usage.variants.length}
          </button>
        ) : (
          <span className='w-6 shrink-0' />
        )}

        {/* 昇格行は見えない親へリダイレクトされて必ず 404 になるのでリンクにしない */}
        {usage.isVariant ? (
          <span className='min-w-0 flex-1 truncate text-sm' title={usage.title}>
            {usage.title}
          </span>
        ) : (
          <Link
            to={`/contents/${usage.id}`}
            className='min-w-0 flex-1 truncate text-sm hover:underline'
            title={usage.title}
          >
            {usage.title}
          </Link>
        )}

        <div className='hidden h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-muted sm:block'>
          <div
            className='h-full bg-primary'
            style={{ width: `${toPercent(usage.bytes, maxBytes)}%` }}
          />
        </div>

        <span className='w-20 shrink-0 text-right text-sm tabular-nums text-muted-foreground'>
          {formatSize(usage.bytes)}
        </span>
      </div>

      {expanded && (
        // 同一グループはタイトルを共有するので、内訳の見出しは label（無ければ
        // `main` / `variantN`）で出す。割合の分母はこの作品の合計
        <ul className='mb-2 ml-9 border-l border-border pl-3'>
          <BreakdownRow
            name={usage.label || MAIN_FALLBACK_LABEL}
            to={`/contents/${usage.id}`}
            bytes={usage.ownBytes}
            totalBytes={usage.bytes}
          />
          {usage.variants.map((variant, index) => (
            <BreakdownRow
              key={variant.id}
              name={variant.label || variantFallbackLabel(index + 1)}
              to={`/contents/${usage.id}?variant=${variant.id}`}
              bytes={variant.bytes}
              totalBytes={usage.bytes}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

interface BreakdownRowProps {
  name: string;
  /** 詳細ページ。バリアントは親 + ?variant で、詳細側のリダイレクトを1往復省く */
  to: string;
  bytes: number;
  /** 割合の分母。作品全体（本体 + 全バリアント）の容量 */
  totalBytes: number;
}

function BreakdownRow({ name, to, bytes, totalBytes }: BreakdownRowProps) {
  return (
    <li className='flex items-center gap-3 py-1 text-xs text-muted-foreground'>
      <Link to={to} className='min-w-0 flex-1 truncate hover:underline' title={name}>
        {name}
      </Link>
      <span className='w-10 shrink-0 text-right tabular-nums'>
        {formatPercent(bytes, totalBytes)}
      </span>
      <span className='w-20 shrink-0 text-right tabular-nums'>{formatSize(bytes)}</span>
    </li>
  );
}
