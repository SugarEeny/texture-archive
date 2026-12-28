import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/**
 * ページ番号ジャンプ。
 *
 * **入力の state をグリッドと同じコンポーネントに置かない**のが要点。同居させると
 * 1打鍵ごとに全ページ分のセルが再レンダーされ、しかもこの入力は総ページ数が多いときだけ
 * 出るので「最も重い作品でだけ発火する」構造になる。
 */
export function ArticleMediaPickerJump({
  totalPages,
  onJump
}: {
  totalPages: number;
  onJump: (page: number) => void;
}) {
  const [value, setValue] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value);

  const handleJump = () => {
    const page = Number(value);
    if (!Number.isInteger(page) || page < 1 || page > totalPages) return;
    onJump(page);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleJump();
  };

  return (
    <div className='flex items-center gap-2'>
      <label htmlFor='article-media-picker-jump' className='text-xs text-muted-foreground'>
        ページ番号
      </label>
      <Input
        id='article-media-picker-jump'
        type='number'
        min={1}
        max={totalPages}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        className='w-24'
      />
      <Button type='button' variant='secondary' size='sm' onClick={handleJump}>
        移動
      </Button>
      <span className='text-xs text-muted-foreground'>全{totalPages}ページ</span>
    </div>
  );
}
