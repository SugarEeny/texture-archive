import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ArticleMediaPickerJump } from './ArticleMediaPickerJump';
import { api } from '../../services/api';
import { buildTaImageMarkdown, pickerRef } from '../../utils/markdown/taRef';
import { logger } from '../../utils/logger';
import type { ContentDetail } from '../../types/ui';

/**
 * ジャンプ入力を出す閾値。これ以下ならスクロールで十分見つかるので、
 * 常に出すと使わない入力欄がグリッドの上に居座るだけになる。
 */
const JUMP_INPUT_THRESHOLD = 100;

interface ArticleMediaPickerPagesProps {
  /** ページを選ぶ作品。メタ・サムネイル URL はこの作品の id で取る */
  content: Pick<ContentDetail, 'id' | 'totalPages'>;
  /** 同じ家族の別の作品（差分）のページを挿すときだけ、その作品の id。自作品では渡さない（`ta:page/N`） */
  refContentId?: number;
  onPick: (snippet: string) => void;
  /** グリッドの列数などの className。既定は幅に応じて 3〜6 列 + gap-2（左列に置くときは列数と gap を渡す） */
  gridClassName?: string;
}

const DEFAULT_GRID_CLASS = 'grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6';

interface PageCellProps {
  page: number;
  src: string;
  /** そのページを含むファイル名（title に出す）。メタ取得に失敗した場合は undefined */
  fileLabel: string | undefined;
  onPick: (page: number) => void;
}

/**
 * `api.getContentPageUrl` は同じ入力なら同じ文字列を返すので memo が素直に効く。
 * `[content-visibility:auto]` はレイアウト・ペイントを省くだけで React の再調整は省かない
 */
const PageCell = memo(function PageCell({ page, src, fileLabel, onPick }: PageCellProps) {
  const handleClick = () => onPick(page);

  return (
    <button
      type='button'
      data-page={page}
      aria-label={`ページ${page}`}
      onClick={handleClick}
      title={fileLabel}
      // 仮想化しない代わりに content-visibility で画面外セルのレイアウトを省く。
      // 正方形（高さは幅で決まる）なので見込み高さは目安（auto で一度描けば実寸を覚える）
      className='rounded-sm border border-border bg-background p-0.5 text-left transition-colors hover:bg-accent [content-visibility:auto] [contain-intrinsic-size:auto_56px]'
    >
      <span className='relative block'>
        <img
          src={src}
          alt=''
          loading='lazy'
          decoding='async'
          className='aspect-square w-full rounded-sm object-contain'
        />
        <Badge variant='secondary' className='absolute bottom-1 left-1'>
          {page}
        </Badge>
      </span>
    </button>
  );
});

/**
 * 記事へ挿入するページを選ぶグリッド。`ta:page/N` は 1 始まりの通しページ番号。
 *
 * ファイル名は「補助情報」として扱う: 複数巻を1作品にまとめた cbz では通しページ番号だけ
 * では何巻の何ページか分からないため出すが、取得に失敗してもグリッド自体は選べる状態を保つ
 * （挿入という主目的はページ番号だけで完結する）。
 */
export function ArticleMediaPickerPages({
  content,
  refContentId,
  onPick,
  gridClassName = DEFAULT_GRID_CLASS
}: ArticleMediaPickerPagesProps) {
  const [pageLabels, setPageLabels] = useState<ReadonlyMap<number, string>>(new Map());
  const gridRef = useRef<HTMLDivElement>(null);

  const contentId = content.id;
  const totalPages = content.totalPages;

  useEffect(() => {
    if (totalPages === 0) return;
    let cancelled = false;

    void (async () => {
      try {
        const { metas } = await api.getContentPageMetas(contentId);
        if (cancelled) return;
        const labels = new Map<number, string>();
        for (const meta of metas) {
          const label = meta.fileName ?? meta.filePath;
          if (label !== null && label !== '') labels.set(meta.page, label);
        }
        setPageLabels(labels);
      } catch (err) {
        // 縮退（ファイル名なし）で続行する。ここで諦めるとページ挿入自体ができなくなる
        logger.warn('ArticleMediaPickerPages', 'ページメタの取得に失敗（ファイル名なしで継続）', {
          contentId,
          err
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [contentId, totalPages]);

  const pages = useMemo(() => Array.from({ length: totalPages }, (_, i) => i + 1), [totalPages]);

  const handlePick = useCallback(
    (page: number) => {
      onPick(
        buildTaImageMarkdown(pickerRef({ kind: 'page', page }, refContentId), `ページ${page}`)
      );
    },
    [onPick, refContentId]
  );

  const handleJump = useCallback((page: number) => {
    gridRef.current?.querySelector(`[data-page="${page}"]`)?.scrollIntoView({ block: 'center' });
  }, []);

  if (totalPages === 0) {
    return (
      <p className='py-8 text-center text-sm text-muted-foreground'>表示できるページがありません</p>
    );
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-2'>
      {totalPages > JUMP_INPUT_THRESHOLD && (
        <ArticleMediaPickerJump totalPages={totalPages} onJump={handleJump} />
      )}
      <div ref={gridRef} className={`grid min-h-0 flex-1 overflow-y-auto ${gridClassName}`}>
        {pages.map((page) => (
          <PageCell
            key={page}
            page={page}
            src={api.getContentPageUrl(contentId, page, 'thumb')}
            fileLabel={pageLabels.get(page)}
            onPick={handlePick}
          />
        ))}
      </div>
    </div>
  );
}
