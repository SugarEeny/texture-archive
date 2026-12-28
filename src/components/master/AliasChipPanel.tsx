import { X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import type { AliasChipsApi } from '@/hooks/useAliasChips';
import { isImeKeyEvent } from '@/utils/imeGuard';

interface Props {
  /** 必要なぶんだけ narrow して受け取る（dirty / 送信内容はダイアログ側の関心） */
  state: Pick<AliasChipsApi, 'aliases' | 'pending' | 'setPending' | 'addPending' | 'removeAlias'>;
  /** 別名欄の下に出す説明文。種別ごとに解決先の呼称を差し替える（既定はタグ用） */
  hint?: string;
}

/**
 * 別名をチップで編集するパネル。タグ / クリエイター / パブリッシャー / シリーズの
 * 各編集ダイアログの中に置く（タグは `TagFormDialog` に直書き、他3種は `EntityFormDialog`
 * の `slotsAfter` / `slotsBeside` 経由）。
 *
 * 統合で消えた旧名は自動で別名になるが、表記ゆれを先回りで登録できるように手でも足せる。
 * 別名の重複（他レコードが既に持っている等）の検出はサーバーの責務で、
 * 失敗理由はダイアログの送信エラーに出る。
 *
 * 別名には形式の制約が無く「妥当でない入力」が存在しないため、ドメイン入力と違って
 * エラー行を持たない（妥当性の合流はダイアログが `isValid` で行う）。
 */
const DEFAULT_HINT = '登録した別名で入力・検索しても、このタグとして解決されます';

export function AliasChipPanel({ state, hint = DEFAULT_HINT }: Props) {
  const { aliases, pending, setPending, addPending, removeAlias } = state;

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // 日本語入力の変換確定 Enter でチップが増えないよう IME 由来は捨てる（preventDefault もしない）
    if (e.key !== 'Enter' || isImeKeyEvent(e)) return;
    // モーダル側の既定動作に流さず、チップの確定だけに使う
    e.preventDefault();
    addPending();
  }

  return (
    <div>
      <Label className='mb-1 block'>別名</Label>
      {/* モーダルのカードは高さで伸び続けて画面外に出るので、別名が増えたら枠内で送る */}
      <div className='flex max-h-32 flex-wrap items-center gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-1.5'>
        {aliases.map((alias) => (
          <span
            key={alias}
            className='inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2 pr-1 text-xs text-muted-foreground'
          >
            <span className='truncate'>{alias}</span>
            <button
              type='button'
              aria-label={`${alias} を削除`}
              className='rounded-full p-0.5 transition-colors hover:bg-accent hover:text-foreground'
              onClick={() => removeAlias(alias)}
            >
              <X className='size-3' aria-hidden='true' />
            </button>
          </span>
        ))}
        <input
          aria-label='別名を追加'
          value={pending}
          onChange={(e) => setPending(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder='入力して Enter'
          className='min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60'
        />
      </div>
      <p className='mt-1 text-xs text-muted-foreground'>{hint}</p>
    </div>
  );
}
