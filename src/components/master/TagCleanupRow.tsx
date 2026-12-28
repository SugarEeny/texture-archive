import React, { useMemo, useState } from 'react';
import { includesMatch } from '@/utils/kanaMatch';
import { ArrowRight, X } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { formatTagName } from '@/utils/tagUtils';
import {
  MAX_TARGETS_PER_ROW,
  nameKey,
  type CleanupTarget
} from '@/pages/MasterTagCleanupPage/tagCleanupPlan';
import type { TagDetail } from '@/services/api';

/** 候補パネルに出す既存タグ。`TagDetail` を丸ごと配らず必要な3つに絞る */
export interface TagCleanupOption {
  id: number;
  name: string;
  primaryParentTitle: string | null;
}

interface Props {
  /** 分割される元タグ */
  tag: TagDetail;
  /** 編集中の分割先。検出結果はあくまで初期値で、ここは行ごとに書き換わる */
  targets: CleanupTarget[];
  checked: boolean;
  /** 実行中。二度押しと編集の割り込みを止める */
  busy?: boolean;
  /** 既存タグの候補。**親側で useMemo した安定参照**を渡すこと（memo が効かなくなる） */
  options: TagCleanupOption[];
  onToggle: (tagId: number) => void;
  onChangeTargets: (tagId: number, next: CleanupTarget[]) => void;
}

/** 候補の表示数。数百件を一度に描いても選べないので先頭だけ出す */
const SUGGESTION_LIMIT = 8;

function TagCleanupRowBase({
  tag,
  targets,
  checked,
  busy = false,
  options,
  onToggle,
  onChangeTargets
}: Props) {
  const [pending, setPending] = useState('');

  const suggestions = useMemo(() => {
    const q = pending.trim();
    if (q === '') return [];
    const chosen = new Set(targets.map((t) => nameKey(t.name)));
    const out: TagCleanupOption[] = [];
    for (const option of options) {
      if (out.length >= SUGGESTION_LIMIT) break;
      // 元タグ自身を引き継ぎ先にはできない（サーバーが 400 で弾く）
      if (option.id === tag.id || chosen.has(nameKey(option.name))) continue;
      if (!includesMatch(option.name, q)) continue;
      out.push(option);
    }
    return out;
  }, [options, pending, targets, tag.id]);

  const isFull = targets.length >= MAX_TARGETS_PER_ROW;

  function addTarget(target: CleanupTarget) {
    setPending('');
    if (isFull) return;
    if (targets.some((t) => nameKey(t.name) === nameKey(target.name))) return;
    onChangeTargets(tag.id, [...targets, target]);
  }

  function commitPending() {
    const name = pending.trim();
    if (name === '') return;
    // 既存タグと同じ名前なら、その id に寄せる（新規作成ではなく統合になる）
    const existing = options.find((o) => nameKey(o.name) === nameKey(name));
    addTarget({ id: existing?.id ?? null, name });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    // 親のフォーム送信などに流さず、チップの確定だけに使う
    e.preventDefault();
    commitPending();
  }

  function removeTargetAt(index: number) {
    onChangeTargets(
      tag.id,
      targets.filter((_, i) => i !== index)
    );
  }

  return (
    <div
      data-tag-cleanup-row
      // 分割先の編集にチップ1行ぶんの幅が要るので、グリッドの2列を潰して1行に伸ばす。
      //
      // content-visibility: 画面外の行は描画をスキップする。行の実測は 86px
      // （Chrome / ウィンドウ幅 1512px = コンテンツ列 1024px、チップ2個の行。
      //   幅 640px で 112px・390px で 178px までタグ名の折り返しで伸びる）。
      // contain-intrinsic-size は中身（content box）の高さなので、p-3（24px）と枠線（2px）を引いた 60px を書く
      // （86px を書くと未描画の行が 112px 分の場所を取る）。`auto_` を付けているので、
      // 一度描画された行は実寸が記憶され、この値は初回のあたりとしてだけ効く。
      className='rounded-lg border border-border bg-card p-3 sm:col-span-2 [content-visibility:auto] [contain-intrinsic-size:auto_60px]'
    >
      <div className='flex items-start gap-2.5'>
        <Checkbox
          checked={checked}
          // 引き継ぎ先が無い写像はサーバーが 400 で弾くので、選ばせない
          disabled={busy || targets.length === 0}
          aria-label={`${tag.name} を選択`}
          className='mt-0.5 shrink-0'
          onCheckedChange={() => onToggle(tag.id)}
        />
        <div className='min-w-0 flex-1 space-y-1.5'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            <span className='text-sm text-muted-foreground line-through break-all'>{tag.name}</span>
            <ArrowRight className='size-3.5 shrink-0 text-muted-foreground' aria-hidden='true' />
            <span className='text-xs text-muted-foreground'>{tag.contentCount ?? 0}件</span>
          </div>

          {/* 分割先が増えても行が伸び続けないよう枠内で送る（PlatformDomainsPanel と同じ作法） */}
          <div className='flex max-h-32 flex-wrap items-center gap-1.5 overflow-y-auto rounded-lg border border-border bg-background p-1.5'>
            {targets.map((target, index) => (
              <span
                key={`${target.id ?? 'new'}-${target.name}`}
                className='inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pl-2 pr-1 text-xs'
              >
                <span className='truncate'>{target.name}</span>
                {target.id === null && (
                  <span className='shrink-0 text-[10px] text-muted-foreground'>新規</span>
                )}
                <button
                  type='button'
                  disabled={busy}
                  aria-label={`${target.name} を分割先から外す`}
                  className='rounded-full p-0.5 transition-colors hover:bg-accent hover:text-foreground'
                  onClick={() => removeTargetAt(index)}
                >
                  <X className='size-3' aria-hidden='true' />
                </button>
              </span>
            ))}
            <input
              aria-label={`${tag.name} の分割先を追加`}
              value={pending}
              disabled={busy || isFull}
              onChange={(e) => setPending(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={isFull ? '' : '入力して Enter'}
              className='min-w-[8rem] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/60'
            />
          </div>

          {suggestions.length > 0 && (
            <div className='flex max-h-24 flex-wrap gap-1 overflow-y-auto'>
              {suggestions.map((option) => (
                <button
                  key={option.id}
                  type='button'
                  disabled={busy}
                  aria-label={`${option.name} を分割先に追加`}
                  className='rounded-full bg-muted px-2 py-0.5 text-xs transition-colors hover:bg-primary/10 hover:text-primary'
                  onClick={() => addTarget({ id: option.id, name: option.name })}
                >
                  + {formatTagName(option.name, option.primaryParentTitle)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 括弧を含むタグ1件を「元タグ → 分割先」で見せ、分割先をその場で編集させる行。
 *
 * 数百行が同時に並ぶ画面なので `memo` で包む。親から渡すコールバックと `options` は
 * 参照を安定させること（毎レンダー新しい参照を渡すと memo が素通りになる）。
 */
export const TagCleanupRow = React.memo(TagCleanupRowBase);
