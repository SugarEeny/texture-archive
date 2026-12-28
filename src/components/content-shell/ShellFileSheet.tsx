import type { ReactNode } from 'react';
import { BottomSheet } from '../BottomSheet';
import { ArticleInsertSheet } from '../content-article/ArticleInsertSheet';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 渡すと記事のタブ。挿入元のシートになる（無ければ本体・差分のファイル一覧 + プレビュー） */
  articleSections?: readonly InsertSection[];
  /** 記事のタブの挿入元が空のときの「差分を追加」（タブ行の「+」の「差分を追加」と同じ処理） */
  onAddVariant?: () => void;
  /** 見出しの行の右に置く取り込みの口（押せる時だけ渡す） */
  importAction?: ReactNode;
  /** 本体・差分のタブ中の中身（プレビュー + ファイル一覧） */
  children: ReactNode;
}

/**
 * SP のタブ行の「ファイル」で開く下からのシート。中身は選択中のタブに従う。
 * 「メタデータを取り込む」「採録から取り込む」は SP ではタブ行に出さず、ここの見出しの行に置く
 */
export function ShellFileSheet({
  open,
  onOpenChange,
  articleSections,
  onAddVariant,
  importAction,
  children
}: Props) {
  if (articleSections) {
    return (
      <ArticleInsertSheet
        open={open}
        onOpenChange={onOpenChange}
        sections={articleSections}
        onAddVariant={onAddVariant}
      />
    );
  }
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange} title='ファイル一覧とプレビュー'>
      <div className='flex min-h-9 shrink-0 items-center justify-between gap-2 px-3 pb-2'>
        <h2 className='text-base font-semibold'>ファイル</h2>
        {importAction}
      </div>
      {children}
    </BottomSheet>
  );
}
