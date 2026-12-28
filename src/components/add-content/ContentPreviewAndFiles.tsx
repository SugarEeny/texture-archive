import type { ReactNode } from 'react';
import { ChevronUp } from 'lucide-react';
import { ContentCardPreview } from '../common/ContentCardPreview';
import { FileSlotTabs, type ArticleTabProps } from '../add-purchase/FileSlotTabs';
import type { ComponentProps } from 'react';
import { CompactContentCard } from './CompactContentCard';
import { describeSlotFiles } from '../../utils/articleDrafts/describeSlotFiles';

interface Props {
  previewProps: ComponentProps<typeof ContentCardPreview>;
  filesProps: ComponentProps<typeof FileSlotTabs>;
  /** 記事タブ（案 C）。active の間は左列の下を挿入元（body）に差し替える */
  articleTab?: ArticleTabProps;
  /** 通常のファイル一覧の代わりに出すカード（本体の入口 / 本体が記事のときの `.md` の行） */
  fileArea?: ReactNode;
}

/**
 * カードプレビュー + セパレータ + ファイルスロットタブの共通レイアウト。
 * Add ページの左カラムおよび BottomSheet で使用。
 */
export function ContentPreviewAndFiles({ previewProps, filesProps, articleTab, fileArea }: Props) {
  // 記事タブ中は小さな行にして、下の挿入元に縦の余白を渡す
  const compact = articleTab?.active === true;
  return (
    <>
      <div className='px-3 shrink-0'>
        {compact ? (
          <CompactContentCard
            title={previewProps.title}
            thumbnailPreview={previewProps.thumbnailPreview}
            breakdown={describeSlotFiles(filesProps.files.fileSlots)}
            variantCount={filesProps.files.fileSlots.filter((s) => s.type === 'variant').length}
          />
        ) : (
          <ContentCardPreview {...previewProps} />
        )}
      </div>
      <div className='flex justify-center py-1.5 shrink-0'>
        <ChevronUp className='w-4 h-4 text-muted-foreground/40' />
      </div>
      <div className='px-3 flex-1 min-h-0 flex flex-col overflow-hidden'>
        {articleTab?.active ? (
          <div className='flex flex-col flex-1 min-h-0 rounded-xl border border-border overflow-hidden bg-card'>
            <div className='flex flex-col flex-1 min-h-0 overflow-y-auto p-3'>
              {articleTab.body}
            </div>
          </div>
        ) : (
          (fileArea ?? <FileSlotTabs {...filesProps} />)
        )}
      </div>
    </>
  );
}
