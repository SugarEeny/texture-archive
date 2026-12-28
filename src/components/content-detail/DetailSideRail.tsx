import type { ReactNode } from 'react';
import type { ContentDetail } from '../../types/ui';
import { useProcessingStatus } from '../../hooks/useProcessingStatus';
import { DetailRailThumb } from './DetailRailThumb';
import { DetailRailActions } from './DetailRailActions';
import { DetailRailProgress } from './DetailRailProgress';
import { DetailVariantSelect } from './DetailVariantSelect';

interface Props {
  content: ContentDetail;
  selectedId: number;
  /** バリアントタブを開く */
  onOpenVariants: () => void;
  /** 進捗の下に置くもの（続きの作品）。狭い画面ではタブの上に来る */
  belowProgress?: ReactNode;
}

/**
 * 作品詳細の左側（作品そのものを表す面）。タブを切り替えても消えない。
 *
 * **並びはリファレンス DetailB**: サムネ → 操作 → 進捗 → 続きの作品 → 表示中のバリアント。
 * 主ボタンをサムネのすぐ下に置くと、作品を確かめてから押すまでの目の動きが短い。
 * 作品名・チップ・評価・編集は右カラムの見出し（DetailHeadline）が持つ。
 *
 * **狭い画面ではこの箱ごと溶ける（`display: contents`）。** サムネだけを見出しの隣へ
 * 出したいが、素直に縦積みすると作品名がサムネ・操作・進捗の下まで落ちて、
 * ファーストビューに何の作品かが出ない。溶かせば親のグリッドが
 * 「サムネ | 見出し」「操作（全幅）」「タブ（全幅）」と直接置ける。
 * 配置の指定は親（ContentDetailBody）のグリッドに合わせてここが持つ。
 * lg では1列目の2行ぶんを1つのセルとして占める（`row-span-2`）。そうしないと
 * レールの高さが1行目の高さになり、右カラムのタブがレールの下端まで押し下げられる。
 *
 * **`sticky` はページ側のスクロールに任せる。** ここで `h-full` + `overflow` を持つと
 * `#main-scroll-container`（AppLayout）がスクロールを失い、ボトムナビのスクロールリセット・
 * ScrollTopButton・戻ったときの位置復元がまとめて効かなくなる。
 */
export function DetailSideRail({ content, selectedId, onOpenVariants, belowProgress }: Props) {
  const processingInfo = useProcessingStatus(content.id);

  return (
    <div className='contents lg:sticky lg:top-0 lg:row-span-2 lg:block lg:space-y-5 lg:self-start'>
      <div className='col-start-1 row-start-1 lg:col-auto lg:row-auto'>
        <DetailRailThumb content={content} processingInfo={processingInfo} />
      </div>
      <div className='col-span-2 row-start-2 space-y-5 lg:col-auto lg:row-auto lg:col-span-1'>
        <DetailRailActions content={content} targetId={selectedId} />
        <DetailRailProgress content={content} />
        {belowProgress}
        <DetailVariantSelect
          content={content}
          selectedId={selectedId}
          onOpenVariants={onOpenVariants}
        />
      </div>
    </div>
  );
}
