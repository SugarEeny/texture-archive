import { Link } from 'react-router-dom';
import { FileSymlink } from 'lucide-react';
import { Button } from '../ui/button';

interface Props {
  /** 実体の貸し元 */
  fileSource: { id: number; title: string };
}

/**
 * 実体を別の作品から借りている場合に、ファイル一覧の代わりに出す案内。
 *
 * 重複整理で「実体を片方に寄せる」と、この作品はファイルを持たなくなる。
 * 一覧には出続けるので（購入記録は残す）、なぜファイルが無いのかと
 * どこへ行けば読めるのかをここで示す。
 *
 * **カードで囲わない（§7.7.2）。** 形は空状態と同じ（§7.8）— 何が無いかと
 * 次の一手を出す。ここでは「ファイルを持たない」と「参照先を開く」。
 */
export function DetailFileSourceCard({ fileSource }: Props) {
  return (
    <div className='flex flex-col items-center gap-2 py-12 text-center'>
      <FileSymlink className='size-7 text-muted-foreground' strokeWidth={1.5} aria-hidden />
      <p className='text-sm text-muted-foreground'>この作品はファイルを持ちません</p>
      <p className='max-w-md text-[11px] text-muted-foreground'>
        <span className='font-medium text-foreground'>{fileSource.title}</span>
        の実体を参照しています。読むと参照先の作品が開き、読書位置やブックマークも参照先に記録されます。
      </p>
      <Button size='sm' variant='outline' className='mt-1' asChild>
        <Link to={`/contents/${fileSource.id}`}>参照先を開く</Link>
      </Button>
    </div>
  );
}
