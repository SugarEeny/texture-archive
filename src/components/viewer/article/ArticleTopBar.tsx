import type { ReactNode } from 'react';
import { ChevronDown, Pencil, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/button';
import {
  FLOATING_SURFACE,
  FLOATING_ICON,
  FLOATING_TEXT_STRONG,
  FLOATING_TEXT_MUTED,
  FLOATING_HOVER
} from '../floatingMenuStyles';

interface Props {
  title: string;
  /** 元の記事の URL。無ければ出さない */
  sourceUrl: string | null;
  /** 整形済みの公開日時。無ければ出さない */
  releasedLabel: string | null;
  /** 指定されるとタイトルをボタン化してバリアント一覧を開く */
  onOpenVariants?: () => void;
  /** 編集画面の URL。編集できないときは null */
  editUrl: string | null;
  onClose: () => void;
  /** true で上へ逃がして隠す（スクロール連動）。隠れている間は inert でフォーカスも通さない */
  hidden?: boolean;
  /** 「関連作品」のボタンとメニュー */
  relationMenu?: ReactNode;
}

const HTTP_URL = /^https?:\/\//i;

/**
 * 記事ビューアーの浮遊バー。ViewerFloatingTopBar の作法（面・位置・safe-area）を踏襲し、
 * 1 行目に題名（バリアントがあれば ▾ 付きのボタン）・編集・閉じる、
 * 2 行目に元 URL と公開日時を出す（どちらも無ければ 2 行目ごと出さない）。
 */
export function ArticleTopBar({
  title,
  sourceUrl,
  releasedLabel,
  onOpenVariants,
  editUrl,
  onClose,
  hidden = false,
  relationMenu
}: Props) {
  const titleBlock = (
    <span className='flex min-w-0 items-center gap-1'>
      <span className={`${FLOATING_TEXT_STRONG} truncate text-base font-bold leading-tight`}>
        {title}
      </span>
      {onOpenVariants && <ChevronDown className={`size-3.5 shrink-0 ${FLOATING_TEXT_MUTED}`} />}
    </span>
  );
  const hasMeta = Boolean(sourceUrl) || Boolean(releasedLabel);

  return (
    <div
      data-testid='viewer-top-bar'
      data-hidden={hidden || undefined}
      inert={hidden}
      className={`fixed left-1/2 top-[calc(1.5rem+var(--viewer-safe-top))] z-[70] w-[calc(100%-2rem)] max-w-4xl -translate-x-1/2 transition-[transform,opacity] duration-200 motion-reduce:transition-none ${
        hidden ? 'pointer-events-none -translate-y-[calc(100%+3rem)] opacity-0' : ''
      }`}
    >
      <div
        className={`${FLOATING_SURFACE} rounded-xl px-4 py-3 shadow-overlay backdrop-blur-[24px]`}
      >
        <div className='flex items-center justify-between gap-3'>
          {onOpenVariants ? (
            <button
              type='button'
              title='バリアント切り替え'
              onClick={onOpenVariants}
              className={`min-w-0 flex-1 rounded-lg px-1 text-left transition-colors ${FLOATING_HOVER}`}
            >
              {titleBlock}
            </button>
          ) : (
            <div className='min-w-0 flex-1 px-1'>{titleBlock}</div>
          )}
          <div className='flex shrink-0 items-center gap-1'>
            {relationMenu}
            {editUrl && (
              <Button asChild variant='ghost' size='icon' title='編集' className={FLOATING_ICON}>
                <Link to={editUrl} aria-label='編集'>
                  <Pencil className='size-5' />
                </Link>
              </Button>
            )}
            <Button
              variant='ghost'
              size='icon'
              onClick={onClose}
              title='閉じる'
              className={FLOATING_ICON}
            >
              <X className='size-5' />
            </Button>
          </div>
        </div>
        {hasMeta && (
          <div
            data-testid='article-meta-row'
            className={`mt-1 flex items-center gap-3 px-1 text-xs ${FLOATING_TEXT_MUTED}`}
          >
            {sourceUrl && <SourceLink url={sourceUrl} />}
            {releasedLabel && <span className='shrink-0'>{releasedLabel}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

function SourceLink({ url }: { url: string }) {
  if (!HTTP_URL.test(url)) return <span className='min-w-0 flex-1 truncate'>{url}</span>;
  return (
    <a
      href={url}
      target='_blank'
      rel='noopener noreferrer'
      title={url}
      className='min-w-0 flex-1 truncate underline-offset-2 hover:underline'
    >
      {url}
    </a>
  );
}
