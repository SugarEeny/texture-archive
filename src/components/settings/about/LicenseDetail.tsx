import { CenteredSpinner } from '@/components/common/CenteredSpinner';
import { useLicenseText } from '@/hooks/useLicenses';
import type { LicenseEntry } from '@/types/licenses';
import { ExternalTextLink } from './ExternalTextLink';

function LicenseText({ textId }: { textId: string }) {
  const text = useLicenseText(textId);
  if (text.status === 'error') {
    return <p className='text-sm text-destructive'>全文を読み込めませんでした</p>;
  }
  if (text.status !== 'ready') return <CenteredSpinner />;
  return (
    <pre
      // 選び直したら先頭から読ませる
      key={textId}
      tabIndex={0}
      className='min-h-0 flex-1 overflow-y-auto rounded-lg bg-muted p-3 font-mono text-xs leading-[18px] whitespace-pre-wrap wrap-anywhere'
    >
      {text.value}
    </pre>
  );
}

/** 名前・版・ライセンス名・配布元と、ライセンスの全文 */
export function LicenseDetail({ entry }: { entry: LicenseEntry }) {
  return (
    <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4'>
      <div className='flex shrink-0 flex-col gap-1'>
        <h3 className='text-base font-semibold wrap-anywhere'>{entry.name}</h3>
        <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground'>
          <span>{[entry.version, entry.license].filter(Boolean).join(' · ')}</span>
          <ExternalTextLink href={entry.url}>配布元</ExternalTextLink>
        </div>
      </div>
      {entry.textId === null ? (
        <p className='rounded-lg bg-muted p-3 text-sm'>ライセンスの全文は同梱されていません</p>
      ) : (
        <LicenseText textId={entry.textId} />
      )}
    </div>
  );
}
