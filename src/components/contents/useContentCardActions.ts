import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Content } from '../../types/ui';
import { useProcessingStatus } from '../../hooks/useProcessingStatus';
import { useCardMenuGuard } from '../../hooks/useCardMenuGuard';
import { useMenuOutsideShield } from '../../hooks/useMenuOutsideShield';
import { useLongPressScale } from '../../hooks/useLongPressScale';
import {
  isAudioContentType,
  isTextContentType,
  isVideoContentType
} from '../../utils/contentTypeGroups';
import { buildViewerUrl } from '../../utils/viewerUrl';
import { resolveCardItemUrl } from '../../utils/cardItemUrl';
import { withOriginContext } from '../../utils/contentOriginQuery';
import { resolveContentsListScope } from '../../utils/contentsListScope';
import {
  computeSeekPage,
  computeSeekMs,
  computeSeekOffset,
  formatSeekLabel
} from '../../utils/progressLabel';
import { resolveActiveItem, type CardActiveItem } from '../../utils/cardActiveItem';

export interface SelectionProps {
  isSelected: boolean;
  selectionModeRef: React.RefObject<boolean>;
  index: number;
  onSelect: (id: string, index: number, allIds: string[], event: React.MouseEvent) => boolean;
  onAddToSelection: (id: string) => void;
}

/**
 * ContentCard のクリック / シーク / メニュー系ハンドラ一式を束ねるフック。
 *
 * ゴミ箱（`/trash`）では作品を「読む」対象ではなく「復元 / 完全削除する」対象として
 * 扱うため、詳細・ビューアーへの遷移経路をすべて塞ぎ、クリックは常に選択に倒す。
 * 判定はカードごとに prop を配らず、既に呼んでいる `useLocation` から導出する
 * （4形式のカードと React.memo の比較関数を触らずに済む）。
 */
export function useContentCardActions(product: Content, selection?: SelectionProps) {
  const navigate = useNavigate();
  // 入口（カスタムビュー等）から一覧を見ている間は、作品ページへの遷移にその文脈を引き継ぐ
  // （サイドバーが詳細項目をその入口の下にぶら下げる）
  const location = useLocation();
  const isTrash = resolveContentsListScope(location.pathname) === 'trash';
  const isSelected = selection?.isSelected ?? false;
  const processingInfo = useProcessingStatus(product.id);
  // アップロード中・finalize 中の作品は開かない（サーバーも 409 で止める）。ゴミ箱と同じく遷移の入口を全部塞ぐ
  const isBlocked = isTrash || (processingInfo?.blocksAccess ?? false);
  const go = (path: string) => {
    if (!isBlocked) navigate(withOriginContext(path, location));
  };
  const open = (path: string) => {
    if (!isBlocked) navigate(path);
  };
  const menuGuard = useCardMenuGuard();
  // modal={false} の ContextMenu でも外側クリックが背後のカードに到達しないよう遮断する
  const outsideShield = useMenuOutsideShield();
  const longPress = useLongPressScale();

  // 選択モード/修飾キー押下時はクリックを選択トグルに振り替える。
  // e あり: 該当なら stopPropagation + トグルして true。e なし: 選択中かの判定のみ（スクラブ抑止用）。
  const handleSelectIntent = (e?: React.MouseEvent): boolean => {
    if (!selection) return false;
    // ゴミ箱は遷移先が無いので、修飾キーも選択モードも問わず常に選択として扱う
    const active = isTrash || selection.selectionModeRef.current;
    if (!e) return active;
    if (e.metaKey || e.ctrlKey || e.shiftKey || active) {
      e.stopPropagation();
      selection.onSelect(String(product.id), selection.index, [], e);
      return true;
    }
    return false;
  };

  const handleClick = (e: React.MouseEvent) => {
    // 長押しでコンテキストメニューが開いた直後の click による誤遷移を抑止
    if (menuGuard.isSuppressed()) return;
    if (handleSelectIntent(e)) return;
    // selection が渡らないゴミ箱（読み取り専用の埋め込み等）でも遷移はさせない（go が塞ぐ）
    go(`/contents/${product.id}`);
  };

  // サムネクリック = アクティブアイテム（本体 or カルーセルで選択中のバリアント）を続きから開く。
  // item 省略時は本体（index=0相当）。画像/動画/音声/文章以外は詳細ページを開く（バリアント選択中はそのバリアントの詳細ページ）
  const handleThumbnailClick = (e: React.MouseEvent, item?: CardActiveItem) => {
    if (menuGuard.isSuppressed()) return;
    if (handleSelectIntent(e)) return;
    if (isBlocked) return;
    e.stopPropagation();
    go(resolveCardItemUrl(item ?? resolveActiveItem(product, 0)));
  };

  const handleSeek = (positionPercent: number, item?: CardActiveItem) => {
    const active = item ?? resolveActiveItem(product, 0);
    if (isVideoContentType(active.contentTypeId) || isAudioContentType(active.contentTypeId)) {
      const ms = computeSeekMs(positionPercent, active.currentFileLength);
      if (ms == null) return;
      open(buildViewerUrl(active.id, { t: ms, seek: true }));
    } else if (isTextContentType(active.contentTypeId)) {
      const pos = computeSeekOffset(positionPercent, active.currentFileLength);
      if (pos == null) return;
      open(buildViewerUrl(active.id, { pos }));
    } else {
      const page = computeSeekPage(
        positionPercent,
        active.contentTypeId,
        active.fileCount,
        active.currentFileLength
      );
      if (page == null) return;
      open(buildViewerUrl(active.id, { page }));
    }
  };

  const getSeekLabel = (positionPercent: number, item?: CardActiveItem) => {
    const active = item ?? resolveActiveItem(product, 0);
    return formatSeekLabel(
      positionPercent,
      active.contentTypeId,
      active.fileCount,
      active.currentFileLength
    );
  };

  // 複数ファイル動画/音声: 行の操作（長押し→横ドラッグでスクラブ、または単純クリック）から再生。
  // seek=true は長押しスクラブ確定（明示シーク）、false は単純クリック（キャッシュ位置での再開）。
  // 呼び出し元（TrackRow）から受け取った値をそのまま転送する
  const handleSeekFile = (fileIndex: number, ms: number, seek: boolean, item?: CardActiveItem) => {
    const active = item ?? resolveActiveItem(product, 0);
    open(buildViewerUrl(active.id, { file: fileIndex, t: ms, seek }));
  };

  const handleContextMenuOpen = (open: boolean) => {
    menuGuard.onOpenChange(open);
    outsideShield.onOpenChange(open);
    if (open) longPress.hide();
    if (open && selection && !isSelected && selection.selectionModeRef.current) {
      selection.onAddToSelection(String(product.id));
    }
  };

  const onNavigate = () => go(`/contents/${product.id}`);
  const canEdit =
    !processingInfo &&
    !isTrash &&
    ['purchase', 'subscription', 'social_media'].includes(product.platformType);
  const onEdit = canEdit
    ? () => navigate(`/contents/${product.id}/edit/${product.platformType}`)
    : undefined;

  return {
    isTrash,
    isSelected,
    longPress,
    handleSelectIntent,
    handleClick,
    handleThumbnailClick,
    handleSeek,
    getSeekLabel,
    handleSeekFile,
    /**
     * CardThumbnail へ渡すシーク系 props 一式。ゴミ箱では空にして丸ごと外す
     * （ハンドラが無ければ CardThumbnail 側の「シーク可能」判定も落ち、
     * 進捗バーの操作 UI 自体が出なくなる）。出し分けをこの1か所に閉じ込めるための束
     */
    seekProps: isTrash
      ? {}
      : { onSeek: handleSeek, formatSeekLabel: getSeekLabel, onSeekFile: handleSeekFile },
    handleContextMenuOpen,
    // メニュー項目から Radix モーダルを開く直前に呼ぶ（useMenuOutsideShield の注意参照）
    releaseMenuShield: outsideShield.release,
    onNavigate,
    onEdit
  };
}
