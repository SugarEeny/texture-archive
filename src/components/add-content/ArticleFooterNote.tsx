import { Info } from 'lucide-react';

/** 記事タブ中のフッター左（案 C の foot）。未保存があれば印、無ければ追加ページの案内（note=false で出さない） */
export function ArticleFooterNote({ unsaved, note = true }: { unsaved: boolean; note?: boolean }) {
  if (unsaved) {
    return (
      <span className='inline-flex items-center gap-2 text-xs font-semibold text-warning'>
        <span className='size-1.5 rounded-full bg-warning' aria-hidden='true' />
        未保存の変更あり
      </span>
    );
  }
  // 編集ページは案内を出さない（記事の保存は作品の更新と一緒、と書くのは追加ページだけ）
  if (!note) return null;
  return (
    <span className='inline-flex items-center gap-1 text-xs font-medium text-muted-foreground'>
      <Info className='size-3.5 shrink-0' aria-hidden='true' />
      作品の追加時に、記事もまとめて保存されます
    </span>
  );
}
