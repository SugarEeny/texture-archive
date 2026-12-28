import type { ReactNode, RefObject } from 'react';
import { Textarea } from '../ui/textarea';

interface Props {
  body: string;
  onChangeBody: (value: string) => void;
  bodyRef: RefObject<HTMLTextAreaElement | null>;
  /**
   * ツールバー右端に差し込む要素。画像挿入ピッカーの起動ボタンがここに入る。
   * スロットにしているのは、ピッカーが作品の種別ごとに中身を変えるため
   * （本文ペインに種別の分岐を持ち込まない）
   */
  toolbarSlot?: ReactNode;
  /** 入力欄の最小の高さ。親が高さを決めるときに小さくする */
  textareaClassName?: string;
}

/**
 * 本文の入力ペイン。
 *
 * 記事内の画像は `ta:page/N` / `ta:file/N` でその作品自身のファイルだけを指す。
 * 番号を手で書かせると必ず間違えるので、挿入は原則ピッカー経由にする。
 */
export function ArticleEditorPane({
  body,
  onChangeBody,
  bodyRef,
  toolbarSlot,
  textareaClassName = 'min-h-[24rem]'
}: Props) {
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => onChangeBody(e.target.value);

  return (
    <div className='flex flex-col h-full min-h-0'>
      <div className='flex items-center justify-between gap-2 pb-2 min-h-9'>
        <span className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
          ソース
        </span>
        {toolbarSlot}
      </div>
      <Textarea
        ref={bodyRef}
        value={body}
        onChange={handleChange}
        aria-label='本文'
        spellCheck={false}
        className={`flex-1 resize-none font-mono text-sm leading-relaxed ${textareaClassName}`}
        placeholder={'## 見出し\n\n本文を書きます。'}
      />
    </div>
  );
}
