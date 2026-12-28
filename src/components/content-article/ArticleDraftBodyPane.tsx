import { useState } from 'react';
import { useArticleDraftEditor } from '../../contexts/ArticleDraftsContext';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { ArticleDraftPreview } from './ArticleDraftPreview';
import type { CollectedRefPreviewValue } from './collectedRefPreviewContext';
import { ArticleEditorPane } from './ArticleEditorPane';
import { ArticleSourceFields } from './ArticleSourceFields';
import type { PendingRefPreviewValue } from './pendingRefPreviewContext';

/**
 * 選択中の下書きの入力欄（案 B）。元 URL・公開日時の行、本文の見出し、ソース / プレビューの 2 列。
 * 題名はタブのラベルで編集するのでここには無い。
 * **高頻度側の Context を読むのはここだけ**: 打鍵で再レンダーされるのはこの部品の中に閉じる
 */
export function ArticleDraftBodyPane({
  ctx,
  lookup,
  collectedView,
  hideSourceFields
}: {
  ctx: TaResolveContext;
  lookup?: PendingRefPreviewValue['lookup'];
  collectedView?: CollectedRefPreviewValue | null;
  /** 元 URL・公開日時の欄を出さない（本体の記事。作品自身の値と二重にならないように） */
  hideSourceFields?: boolean;
}) {
  const { draftKey, form, setField, bodyRef } = useArticleDraftEditor();
  // SP だけの切り替え（編集 / プレビュー）。PC では使わない。挿入元はタブ行の「ファイル」のシート
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  if (!form) return null;
  const handleBody = (value: string) => setField('body', value);
  return (
    <div className='flex min-h-0 flex-col gap-3'>
      {!hideSourceFields && <ArticleSourceFields form={form} onChange={setField} />}
      <div className='flex items-baseline justify-between gap-3'>
        <h3 className='text-sm font-semibold'>本文（Markdown）</h3>
        <p className='text-xs text-muted-foreground @max-[700px]/shell:hidden'>
          左の本体・バリアントのファイルを押すとカーソル位置へ挿入
        </p>
      </div>
      {/* SP（左列が隠れる幅）: 本文とプレビューは 2 列にせず、編集 / プレビューの切り替え */}
      <div className='hidden items-center gap-2 @max-[700px]/shell:flex'>
        <div role='tablist' aria-label='表示' className='flex flex-1 gap-1'>
          <ViewTab label='編集' on={view === 'edit'} onSelect={() => setView('edit')} />
          <ViewTab label='プレビュー' on={view === 'preview'} onSelect={() => setView('preview')} />
        </div>
      </div>
      {/* ペインの高さは固定（中身で伸びると本文欄ごとパネルの外へ出る）。
          SP は 1 つずつ見せるが、どちらも描いたままにする（textarea を作り直さず、カーソルを保つ） */}
      <div className='grid h-[max(22rem,calc(100svh-22rem))] min-h-0 grid-cols-2 grid-rows-[minmax(0,1fr)] gap-3 @max-[700px]/shell:h-[max(16rem,calc(100svh-22rem-env(safe-area-inset-bottom)))] @max-[700px]/shell:grid-cols-1'>
        <div className={view === 'edit' ? 'min-h-0' : 'min-h-0 @max-[700px]/shell:hidden'}>
          <ArticleEditorPane
            body={form.body}
            onChangeBody={handleBody}
            bodyRef={bodyRef}
            textareaClassName='min-h-40'
          />
        </div>
        {/* 下書きごとに作り直す（長い本文の待ちの間、前の下書きのプレビューを見せない） */}
        <div className={view === 'preview' ? 'min-h-0' : 'min-h-0 @max-[700px]/shell:hidden'}>
          <ArticleDraftPreview
            key={draftKey}
            body={form.body}
            ctx={ctx}
            lookup={lookup}
            collectedView={collectedView}
          />
        </div>
      </div>
    </div>
  );
}

function ViewTab({ label, on, onSelect }: { label: string; on: boolean; onSelect: () => void }) {
  return (
    <button
      type='button'
      role='tab'
      aria-selected={on}
      onClick={onSelect}
      className={`h-9 flex-1 rounded-lg px-3 text-sm font-medium transition-colors ${
        on ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent'
      }`}
    >
      {label}
    </button>
  );
}
