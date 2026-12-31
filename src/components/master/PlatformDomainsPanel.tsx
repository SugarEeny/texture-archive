import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { PlatformDomainsApi } from '@/hooks/usePlatformDomains';

interface Props {
  /** 必要なぶんだけ narrow して受け取る（dirty / 送信内容はダイアログ側の関心） */
  state: Pick<
    PlatformDomainsApi,
    | 'domains'
    | 'pending'
    | 'setPending'
    | 'addPending'
    | 'removeDomain'
    | 'widerDomains'
    | 'widenTo'
    | 'isValid'
  >;
}

/**
 * プラットフォームのドメインをチップで編集するパネル。
 * `EntityFormDialog` の `slotsBeside`（アイコンの右隣）へ差し込んで使う。
 *
 * 入力は「貼って Enter」だけで済むように、URL を丸ごと貼られてもホスト名へ整える。
 * 厳密な検証（重複登録の検出など）はサーバーの責務で、失敗理由はダイアログの
 * 送信エラー表示にそのまま出る。
 */
export function PlatformDomainsPanel({ state }: Props) {
  const { domains, pending, setPending, addPending, removeDomain, isValid } = state;
  const { widerDomains, widenTo } = state;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    // モーダル側の既定動作（送信）に流さず、チップの確定だけに使う
    e.preventDefault();
    addPending();
  }

  return (
    <div>
      <Label className='mb-1'>ドメイン</Label>
      {/* モーダルのカードは高さで伸び続けて画面外に出るので、ドメインが増えたら枠内で送る */}
      <div className='flex max-h-32 flex-wrap items-center gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-1.5'>
        {domains.map((domain) => (
          <span
            key={domain}
            className='inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2 pr-1 text-xs text-muted-foreground'
          >
            <span className='truncate'>{domain}</span>
            <button
              type='button'
              aria-label={`${domain} を削除`}
              className='rounded-full p-0.5 transition-colors hover:bg-accent hover:text-foreground'
              onClick={() => removeDomain(domain)}
            >
              <X className='size-3' aria-hidden='true' />
            </button>
          </span>
        ))}
        <input
          aria-label='ドメインを追加'
          value={pending}
          onChange={(e) => setPending(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='入力して Enter'
          className='min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60'
        />
      </div>
      {!isValid && (
        <p role='alert' className='mt-1 text-xs text-destructive'>
          ドメインとして解釈できません
        </p>
      )}
      {widerDomains.map((domain) => (
        <p key={domain} className='mt-1 text-xs text-muted-foreground'>
          人ごとにサブドメインが変わるサイトなら、
          <Button
            type='button'
            variant='link'
            className='h-auto max-w-full whitespace-normal p-0 text-left text-xs [overflow-wrap:anywhere]'
            onClick={() => widenTo(domain)}
          >
            {domain} に広げる
          </Button>
          と、ほかの人のページも判定されます
        </p>
      ))}
      <p className='mt-1 text-xs text-muted-foreground'>
        登録したドメインのリンクは、このプラットフォームとして自動で判定されます
      </p>
    </div>
  );
}
