import { useCallback, useMemo, useState } from 'react';
import { Clock, Image as ImageIcon, Plus } from 'lucide-react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { useContentDetail } from '../../hooks/useContentDetail';
import { collectedFileUrl } from '../../utils/collected/collectedRoutes';
import {
  collectedRefKindOf,
  collectedSnippet,
  type InsertSection
} from '../../utils/articleDrafts/insertSources';
import { taRefModeFor } from '../../utils/markdown/resolveTaRef';
import { ArticleMediaPickerFiles } from './ArticleMediaPickerFiles';
import { ArticleMediaPickerPages } from './ArticleMediaPickerPages';
import { ArticleInsertLocalGrid } from './ArticleInsertLocalGrid';
import { Button } from '../ui/button';
import { InsertTiles, type InsertTileData } from './ArticleInsertTiles';

type Collected = Extract<InsertSection, { kind: 'collected' }>;
type Saved = Extract<InsertSection, { kind: 'saved' }>;

const KIND_LABEL = { images: '画像', audio: '音声', video: '動画', other: 'ファイル' } as const;

/** 束（採録の作品ファイル）。位置は 1 始まりで、既存の `ta:<kind>/<n>` を挿す */
function CollectedGrid({
  section,
  onPick,
  disabled
}: {
  section: Collected;
  onPick: (snippet: string) => void;
  disabled: boolean;
}) {
  const { set } = section;
  const kind = collectedRefKindOf(set.kind);
  const tiles = useMemo<InsertTileData[]>(
    () =>
      kind === null
        ? []
        : Array.from({ length: set.fileCount }, (_, i) => {
            const label = `${KIND_LABEL[kind]} ${i + 1}`;
            return {
              key: String(i),
              label,
              snippet: collectedSnippet(kind, i + 1, label),
              ...(kind === 'images'
                ? { src: collectedFileUrl(set.collectedId, i, 'images') }
                : { row: kind === 'other' ? 'file' : kind })
            };
          }),
    [set, kind]
  );
  return <InsertTiles tiles={tiles} onPick={onPick} disabled={disabled} />;
}

const MESSAGE = 'py-4 text-center text-sm text-muted-foreground';

/** 保存済みのスロット。既存のピッカー（ページ / ファイル）を左列の幅で再利用する */
function SavedGrid({ section, onPick }: { section: Saved; onPick: (snippet: string) => void }) {
  const mode = taRefModeFor(section.contentTypeId);
  const detail = useContentDetail(
    section.content || mode === 'none' ? undefined : section.contentId
  );
  const content = section.content ?? detail.content;
  if (mode === 'none') return <p className={MESSAGE}>挿入できるページ・ファイルがありません</p>;
  if (detail.error) return <p className={MESSAGE}>作品を取得できませんでした</p>;
  if (!content) return <p className={MESSAGE}>読み込み中...</p>;
  return mode === 'pages' ? (
    <ArticleMediaPickerPages
      content={content}
      refContentId={section.refContentId}
      onPick={onPick}
      gridClassName='grid-cols-5 gap-1'
    />
  ) : (
    <ArticleMediaPickerFiles
      content={content}
      refContentId={section.refContentId}
      onPick={onPick}
    />
  );
}

function SectionBody({
  section,
  onPick,
  disabled
}: {
  section: InsertSection;
  onPick: (snippet: string) => void;
  disabled: boolean;
}) {
  if (section.kind === 'local') {
    return <ArticleInsertLocalGrid section={section} onPick={onPick} disabled={disabled} />;
  }
  if (section.kind === 'collected') {
    return <CollectedGrid section={section} onPick={onPick} disabled={disabled} />;
  }
  return <SavedGrid section={section} onPick={onPick} />;
}

const NOTE = 'text-[11px] font-medium leading-3.5 text-muted-foreground';

/** 挿入できるものが無いとき。差分（画像のバリアント）を足す口をここに置く */
function EmptyInsert({ onAddVariant }: { onAddVariant?: () => void }) {
  return (
    <div className='flex flex-col items-center gap-2 py-9 text-center'>
      <ImageIcon className='size-7 text-muted-foreground' aria-hidden='true' />
      <p className='text-sm text-muted-foreground'>挿入できる画像・ファイルがありません</p>
      <p className={NOTE}>画像のバリアントを追加すると、ここから本文へ挿入できます</p>
      {onAddVariant && (
        <Button variant='outline' size='sm' onClick={onAddVariant}>
          <Plus className='size-4' aria-hidden='true' />
          差分を追加
        </Button>
      )}
    </div>
  );
}

/** 区画のチップの文言。件数が分かる区画は「<区画名> · <件数>」 */
const chipText = (s: InsertSection): string =>
  s.count === undefined ? s.label : `${s.label} · ${s.count}`;

/**
 * 記事の挿入元（案 B の左列）。区画のチップで切り替え、タイルを押すと選択中の記事の
 * 本文のカーソル位置へ 1 行挿入する。追加ページ・編集ページのどちらの区画も同じ形（InsertSection）で
 * 受け、どちらか自体は知らない。
 *
 * 一覧側の Context だけを読む（編集中の高頻度側を読むと打鍵ごとに左列全体が再レンダーされる）。
 * 保存前のファイルから挿した参照は、保存後に確定する（プレビューが警告色の枠で示す）
 */
export function ArticleInsertPanel({
  sections,
  onInserted,
  onAddVariant
}: {
  sections: readonly InsertSection[];
  /** 1 枚挿したあとに呼ぶ（挿入シートを閉じる） */
  onInserted?: () => void;
  /** 空状態の「差分を追加」。タブ行の「+」の「差分を追加」と同じ処理を渡す。無ければボタンを出さない */
  onAddVariant?: () => void;
}) {
  const { items, activeKey, actions } = useArticleDraftsList();
  const [index, setIndex] = useState(0);
  const active = items.find((i) => i.key === activeKey);
  const canInsert = active !== undefined && active.loaded && !active.removed;
  const { insertSnippet } = actions;
  // 記事が選ばれていないときは押しても何も起きないので、タイルを無効にして理由を出す
  const handlePick = useCallback(
    (snippet: string) => {
      if (!canInsert) return;
      insertSnippet(snippet);
      onInserted?.();
    },
    [canInsert, insertSnippet, onInserted]
  );

  if (sections.length === 0) return <EmptyInsert onAddVariant={onAddVariant} />;
  const section = sections[Math.min(index, sections.length - 1)];
  const hasLocal = sections.some((s) => s.kind === 'local');
  return (
    <div className='flex min-h-0 flex-col gap-2 overflow-y-auto'>
      <p className='text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground'>
        挿入元
      </p>
      <div role='tablist' className='flex flex-wrap gap-1'>
        {sections.map((s, i) => (
          <SectionTab
            key={`${s.kind}:${s.slotKey}`}
            label={chipText(s)}
            on={s === section}
            onSelect={() => setIndex(i)}
          />
        ))}
      </div>
      <p className={NOTE}>
        {canInsert ? '押すと本文のカーソル位置へ挿入します' : '記事を選ぶと挿入できます'}
      </p>
      {hasLocal && (
        <p className={`flex items-center gap-1 ${NOTE}`}>
          <Clock className='size-3.5 shrink-0' aria-hidden='true' />
          アップロード前のファイルです。挿入した参照は保存後に確定します
        </p>
      )}
      {/* 区画ごとに作り直す（折り畳みの開閉を別の区画へ持ち越さない） */}
      <SectionBody
        key={`${section.kind}:${section.slotKey}`}
        section={section}
        onPick={handlePick}
        disabled={!canInsert}
      />
    </div>
  );
}

function SectionTab({ label, on, onSelect }: { label: string; on: boolean; onSelect: () => void }) {
  return (
    <button
      type='button'
      role='tab'
      aria-selected={on}
      onClick={onSelect}
      className={`h-[30px] rounded-lg px-2.5 text-xs font-medium transition-colors ${on ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-accent'}`}
    >
      {label}
    </button>
  );
}
