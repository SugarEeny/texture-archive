import { MoreVertical, Pencil, FileCode, ArrowLeftRight, Link2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem
} from '../ui/dropdown-menu';
import { Tag } from '../common/Tag';
import { StarRating } from '../ui/star-rating';
import type { ContentDetail } from '../../types/ui';
import { formatInfoDate } from '../../utils/contentInfoItems';
import { releaseDateLabelOf } from '../../utils/releaseDateLabel';
import { formatReleaseDateTime } from '../../utils/releaseDateTime';
import { DetailFavoriteButton } from './DetailListActions';

interface Props {
  content: ContentDetail;
  onEdit?: () => void;
  /** ComicInfo.xml のプレビューを開く。書き出しの対象（cbz を 1 つ持つ漫画 / CG 集）でだけ渡す */
  onShowComicInfo?: () => void;
  /** 作品の種類（購入 / サブスク / SNS）を変えるダイアログを開く。管理者の本体にだけ渡す */
  onChangeKind?: () => void;
  /** 関連付けの追加ダイアログを開く。管理者にだけ渡す（関連付けが 0 件のときの唯一の入口） */
  onAddRelation?: () => void;
}

/**
 * 作品の見出し（リファレンス DetailB の右カラム上部）。
 *
 * **ここが持つ項目は情報タブのグリッドに入れない。** 種別と年齢区分はチップ、
 * レーベル・発売日・巻数は名前の下の1行、最終アクセスは右上。同じ値を2か所に出すと、
 * 片方を直したときにもう片方が古いまま残る。
 *
 * **h1 はランプの display（32/38・800）で、詳細ページの作品名にだけ使う**（§2.1）。
 *
 * **「最後に読んだ」ではなく「最終アクセス」。** ビューアーを開いた時だけでなく
 * メタデータ編集でも更新されるので（server/routes/contents/update.ts）、
 * 前者だと編集しただけで日付が動いて誤解を招く。
 *
 * お気に入り★と編集はここに置く。DetailB はアプリバーに出しているが、
 * `AppHeaderCenter` は作品一覧ページ専用に固定されていて per-page のアクションを差せない。
 */
export function DetailHeadline({
  content,
  onEdit,
  onShowComicInfo,
  onChangeKind,
  onAddRelation
}: Props) {
  const navigate = useNavigate();
  const accessedAt = formatInfoDate(content.accessedAt);
  const byline = buildByline(content);

  return (
    <div data-testid='detail-headline' className='space-y-2'>
      <div className='flex flex-wrap items-center gap-2'>
        <Tag variant='accent'>{content.contentTypeName}</Tag>
        {content.maturityRatingLabel && <Tag>{content.maturityRatingLabel}</Tag>}
        <span className='grow' />
        {accessedAt && (
          <span className='text-[11px] font-medium text-muted-foreground'>
            最終アクセス {accessedAt}
          </span>
        )}
        <DetailFavoriteButton contentId={content.id} />
        {(onEdit || onShowComicInfo || onChangeKind || onAddRelation) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant='ghost'
                size='icon'
                className='rounded-full'
                aria-label='この作品の操作'
              >
                <MoreVertical className='size-4' />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              {onEdit && (
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil className='size-4' />
                  編集
                </DropdownMenuItem>
              )}
              {onAddRelation && (
                <DropdownMenuItem onSelect={onAddRelation}>
                  <Link2 className='size-4' />
                  関連付けを追加
                </DropdownMenuItem>
              )}
              {onChangeKind && (
                <DropdownMenuItem onSelect={onChangeKind}>
                  <ArrowLeftRight className='size-4' />
                  作品の種類を変える
                </DropdownMenuItem>
              )}
              {onShowComicInfo && (
                <DropdownMenuItem onSelect={onShowComicInfo}>
                  <FileCode className='size-4' />
                  ComicInfo.xml を表示
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <h1 className='text-[32px] leading-[38px] font-extrabold tracking-[-0.02em]'>
        {content.title}
      </h1>

      <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5'>
        {byline.length > 0 && (
          <p className='flex flex-wrap items-center gap-x-1.5 text-xs font-medium text-muted-foreground'>
            {byline.map((part, i) => (
              <span key={part.key} className='flex items-center gap-x-1.5'>
                {i > 0 && <span aria-hidden='true'>·</span>}
                {part.to ? (
                  <button
                    type='button'
                    onClick={() => navigate(part.to as string)}
                    className='underline decoration-dotted underline-offset-4 hover:decoration-solid hover:text-primary'
                  >
                    {part.text}
                  </button>
                ) : (
                  <span>{part.text}</span>
                )}
              </span>
            ))}
          </p>
        )}
        {/* 評価は一覧カードには出ていたのに詳細に無かった（API は score を返している）。
            一覧と同じ StarRating を使って見え方を揃える */}
        {content.score != null && content.score > 0 && (
          <span data-testid='detail-score' className='flex items-center gap-1.5'>
            <StarRating rating={content.score} readOnly size={14} />
            <span className='text-[11px] font-medium text-muted-foreground'>
              {content.score.toFixed(1)}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * 名前の下の1行。**レーベル · 発売日 · 巻数**の順で、無いものは詰める。
 * レーベルを持たないプラットフォーム（サブスク・SNS）では著者名がその位置に来る。
 */
function buildByline(content: ContentDetail): Array<{ key: string; text: string; to?: string }> {
  const parts: Array<{ key: string; text: string; to?: string }> = [];

  // サークル → 購入の作者（作者のページへ）→ サブスク・SNS の作者の順。
  const owner = content.publisherName
    ? {
        text: content.publisherName,
        to: content.publisherId != null ? `/publishers/${content.publisherId}` : undefined
      }
    : content.purchaseAuthorName
      ? {
          text: content.purchaseAuthorName,
          to: content.purchaseAuthorId != null ? `/creators/${content.purchaseAuthorId}` : undefined
        }
      : { text: content.authorName || content.socialMediaAuthorName, to: undefined };
  if (owner.text) {
    parts.push({ key: 'author', text: owner.text, to: owner.to });
  }

  // 日付だけでは何の日か分からない（投稿サイトの作品は発売日ではない）ので、種別の呼び名を添える。
  // 時刻があれば端末の TZ で添え、日付だけなら暦の日付のまま出す（端末の TZ で読むと西で前日になる）
  const released = formatReleaseDateTime(content.releaseDate, content.releasedAt);
  if (released) {
    parts.push({
      key: 'released',
      text: `${releaseDateLabelOf(content.platformType)} ${released}`
    });
  }

  // volNumber は Float?（1.5 巻がありうる）ので整数へ丸めない
  if (content.volNumber != null) {
    parts.push({ key: 'vol', text: `第${content.volNumber}巻` });
  }

  return parts;
}
