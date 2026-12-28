import { useState } from 'react';
import { Bookmark, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { logger } from '../../../utils/logger';

export interface BookmarkEmptyChoice {
  label: string;
  /** しおりを足す処理。失敗は reject で返す（ここで logger.error して戻す） */
  run: () => Promise<void>;
}

interface Props {
  /** 見出し（既定「ブックマークはまだありません」。音声は「しおりはまだありません」） */
  title?: string;
  /** 補足の文言（画像 / 動画で異なる） */
  description: string;
  /** ボタンの並び。内側の 1 配列が横 1 行（見開きの「p.N」2 つ）、行どうしは縦に積む */
  choiceRows: BookmarkEmptyChoice[][];
  /** true ならボタンを主ボタン + 「+」にする（音声。画像・動画は outline + しおり） */
  primary?: boolean;
}

/**
 * ブックマークが 0 件のときの全幅の空状態。詳細ペインは出さず、「今の位置をブックマーク」の
 * ボタンだけを置く。ボタンは全部 outline（primary なら主ボタン）・実行中は全ボタン無効・失敗しても追加後に自動選択はしない。
 */
export function ViewerBookmarkEmptyState({
  title = 'ブックマークはまだありません',
  description,
  choiceRows,
  primary = false
}: Props) {
  const [busy, setBusy] = useState(false);

  const run = async (choice: BookmarkEmptyChoice) => {
    setBusy(true);
    try {
      await choice.run();
    } catch (err) {
      logger.error('ViewerBookmarkEmptyState', 'ブックマークの追加に失敗', err, {
        label: choice.label
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='flex h-full flex-col items-center justify-center gap-2 px-6 py-8 text-center text-xs leading-normal text-muted-foreground'>
      <Bookmark className='size-7 stroke-[1.5]' aria-hidden />
      <p className='text-sm font-semibold text-foreground'>{title}</p>
      <p>{description}</p>
      <div className='mt-2 flex flex-col items-center gap-2'>
        {choiceRows.map((row) => (
          <div
            key={row.map((c) => c.label).join('|')}
            className='flex flex-wrap justify-center gap-2'
          >
            {row.map((choice) => (
              <Button
                key={choice.label}
                type='button'
                variant={primary ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => void run(choice)}
              >
                {primary ? <Plus /> : <Bookmark />}
                {choice.label}
              </Button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
