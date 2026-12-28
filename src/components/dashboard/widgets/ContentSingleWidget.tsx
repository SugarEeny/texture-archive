import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ContentTypePlaceholder } from '../../common/ContentTypePlaceholder';
import { useWidgetContents } from '../../../hooks/useWidgetContents';
import { useSlideshow, shuffleSlides } from '../../../hooks/useSlideshow';
import { getContentTypeGradientClass } from '../../../utils/contentTypeVisual';
import { fetchContentDetail } from '../../../utils/contentDetailCache';
import { logger } from '../../../utils/logger';
import { cn } from '../../../lib/utils';
import type { ContentSingleWidget as ContentSingleWidgetConfig } from '../../../types/dashboard';

/**
 * ダッシュボードの「単体作品」ウィジェット。1作品のサムネイルを箱いっぱいに飾る。
 *
 * **一覧の項目（ContentTile 等）は使わない**: あちらは選択・右クリック・バッジまで背負った
 * 「並べるための1件」で、ここが欲しいのは「大きく見せるための1枚」だけ。角丸も余白も箱側
 * （WidgetFrame / BoxStyle）が決めるので、ここは画像の収め方とタイトルの重ねだけを持つ。
 *
 * **編集中のクリック抑止はここでは持たない**: WidgetFrame が中身ごと pointer-events を
 * 落とすため、二重に実装すると閲覧時まで死ぬ。
 *
 * mode='fixed' は 1件を ID で取り、mode='slideshow' は query の候補を intervalSec ごとに送る。
 */

type Transition = ContentSingleWidgetConfig['transition'];

/** 表示に必要な最小の形。一覧 API（Content.type）と個別 API（ContentDetail.contentTypeId）を吸収する */
interface ContentSlide {
  id: number;
  title: string;
  contentTypeId: string;
  thumbnailUrl: string | null;
}

/**
 * 切り替え効果。**キー付き要素の再マウントで enter アニメーションを鳴らす**方式なので、
 * 前後2枚を重ねて持つ必要がない（UnifiedModal と同じ tw-animate-css の作法）。
 * `motion-reduce:animate-none` は必須 — フォトフレーム用途で延々と動くため、
 * 「動きを減らす」設定の端末では静止させる。
 */
const TRANSITION_CLASS: Record<Transition, string> = {
  none: '',
  fade: 'animate-in fade-in duration-700 motion-reduce:animate-none',
  slide: 'animate-in slide-in-from-right duration-500 motion-reduce:animate-none'
};

/** 固定表示の取得状態。ID ごとに持ち、切り替え直後に前の作品が残らないようにする */
type FixedState =
  | { status: 'idle' }
  | { status: 'ready'; id: number; slide: ContentSlide }
  | { status: 'error'; id: number };

interface SlideViewProps {
  slide: ContentSlide;
  fit: ContentSingleWidgetConfig['fit'];
  showTitle: boolean;
  transition: Transition;
}

/**
 * 1枚分の描画。**呼び出し側が `key={slide.id}` を付けて再マウントさせる**こと
 * （enter アニメーションの再生と、画像読み込み失敗フラグのリセットを兼ねる）。
 */
function SlideView({ slide, fit, showTitle, transition }: SlideViewProps) {
  const [imgError, setImgError] = useState(false);
  const showPlaceholder = !slide.thumbnailUrl || imgError;

  return (
    <Link
      to={`/contents/${slide.id}`}
      data-testid='content-single-slide'
      className={cn(
        'absolute inset-0 block',
        // contain の余白は種別グラデーションを下地にする（RowThumbnail と同じ扱い）
        getContentTypeGradientClass(slide.contentTypeId),
        TRANSITION_CLASS[transition]
      )}
    >
      {showPlaceholder ? (
        <ContentTypePlaceholder contentTypeId={slide.contentTypeId} iconSize={56} />
      ) : (
        <img
          src={slide.thumbnailUrl ?? ''}
          alt={slide.title}
          draggable={false}
          onError={() => setImgError(true)}
          className={cn('h-full w-full', fit === 'contain' ? 'object-contain' : 'object-cover')}
        />
      )}
      {showTitle && (
        // 下地は任意の画像なのでテーマトークンが効かない。サムネ上の文字は
        // ThumbnailBadges / ProcessingOverlay と同じく黒帯 + 白文字で読ませる
        <p
          data-testid='content-single-title'
          className='absolute inset-x-0 bottom-0 line-clamp-2 bg-gradient-to-t from-black/70 to-transparent p-2 text-sm font-medium text-white'
        >
          {slide.title}
        </p>
      )}
    </Link>
  );
}

/**
 * 中身が無いときの一言。編集中に「次に何をすればいいか」まで言い切る。
 * 失敗は tone='error' で赤くする — 同じ useWidgetContents のエラーが
 * ContentListWidget では赤く出るので、同じ原因が箱によって違う色になると誤解を招く。
 */
function EmptyNote({
  title,
  hint,
  tone = 'muted'
}: {
  title: string;
  hint?: string;
  tone?: 'muted' | 'error';
}) {
  return (
    <div className='flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center'>
      <p className={cn('text-sm', tone === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
        {title}
      </p>
      {hint && <p className='text-xs text-muted-foreground/70'>{hint}</p>}
    </div>
  );
}

interface Props {
  widget: ContentSingleWidgetConfig;
  /** 編集モード中か。**未設定の案内を出すかどうかだけ**に効く（TextWidget / LinkWidget と同じ） */
  isEditing?: boolean;
}

export function ContentSingleWidget({ widget, isEditing = false }: Props) {
  const isSlideshow = widget.mode === 'slideshow';
  const fixedId = isSlideshow ? null : widget.contentId;

  // --- 固定表示: ID で1件だけ取る（候補一覧の口では ID 指定ができないため個別 API） ---
  // 設定ドロワーの ContentSingleFields も同じ作品を要りようとするので、取得は dedup 経由にする
  const [fixedState, setFixedState] = useState<FixedState>({ status: 'idle' });
  useEffect(() => {
    if (fixedId === null) return;
    let cancelled = false;
    fetchContentDetail(fixedId)
      .then((detail) => {
        if (cancelled) return;
        setFixedState({
          status: 'ready',
          id: fixedId,
          slide: {
            id: detail.id,
            title: detail.title,
            contentTypeId: detail.contentTypeId,
            thumbnailUrl: detail.thumbnailUrl
          }
        });
      })
      .catch((err: unknown) => {
        logger.error('dashboard', '単体作品ウィジェットの作品取得に失敗しました', err, { fixedId });
        if (!cancelled) setFixedState({ status: 'error', id: fixedId });
      });
    return () => {
      cancelled = true;
    };
  }, [fixedId]);

  // --- スライドショー: 候補を取ってコマ送りする ---
  const { contents, isLoading, error } = useWidgetContents({
    query: widget.query,
    limit: widget.limit,
    enabled: isSlideshow
  });
  // ランダムは候補が変わるまで並びを固定する（描画のたびに引き直すと同じ作品が続けて出る）
  const ordered = useMemo(
    () => (widget.order === 'random' ? shuffleSlides(contents) : contents),
    [contents, widget.order]
  );
  const index = useSlideshow({
    length: ordered.length,
    intervalSec: widget.intervalSec,
    enabled: isSlideshow
  });

  let slide: ContentSlide | null = null;
  let fallback: ReactNode = null;
  if (isSlideshow) {
    const current = ordered[index];
    if (current) {
      slide = {
        id: current.id,
        title: current.title,
        contentTypeId: current.type,
        thumbnailUrl: current.thumbnailUrl ?? null
      };
    } else if (error) {
      fallback = <EmptyNote title={error} tone='error' />;
    } else if (!isLoading) {
      // これは「未設定」ではなく**見ている人の文脈での0件**という結果なので閲覧中も出す
      fallback = <EmptyNote title='作品がありません' hint='絞り込み条件に合う作品がありません' />;
    }
  } else if (fixedId === null) {
    // 未設定の案内は編集中だけ。公開した盤を開いた人にとっては触れないパネルの話で、
    // 案内を出しても何もできない。閲覧中は空の箱のまま置く（TextWidget / LinkWidget と同じ）
    fallback = isEditing ? (
      <EmptyNote title='作品を選んでください' hint='設定パネルの「作品を選ぶ」から選べます' />
    ) : null;
  } else if (fixedState.status === 'ready' && fixedState.id === fixedId) {
    slide = fixedState.slide;
  } else if (fixedState.status === 'error' && fixedState.id === fixedId) {
    fallback = <EmptyNote title='作品の取得に失敗しました' tone='error' />;
  }

  return (
    <div
      data-testid='content-single-widget'
      data-fit={widget.fit}
      className='relative h-full w-full overflow-hidden'
    >
      {slide ? (
        <SlideView
          key={slide.id}
          slide={slide}
          fit={widget.fit}
          showTitle={widget.showTitle}
          transition={widget.transition}
        />
      ) : (
        fallback
      )}
    </div>
  );
}
