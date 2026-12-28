import { useMemo } from 'react';
import { CollectedArticlePreview } from '../../content-article/CollectedArticlePreview';
import { buildCollectedDialogFileSets } from '../../../utils/collected/collectedFilesChoice';
import { useCollectedFilesDetail } from '../../../hooks/collected/useCollectedFilesDetail';
import type { CollectedItem, CollectedResolved } from '../../../services/api/inboxApi';

interface Props {
  item: CollectedItem;
  resolved: CollectedResolved | null;
  resolvedError: string | null;
}

/**
 * /inbox の記事タブ。本文は `resolved.articleBody`（useCollectedDetail 経由）を見せるだけで、
 * 取り込まれるかの印は付けない（rows を渡さない）。画像・音声・動画は採録の実ファイルを引く。
 * 一覧の要約にはファイル名が無く psd / clip の位置を見分けられないので、束の詳細を取り終えてから描く
 * （取得に失敗したら要約で描き、psd は画像の読み込み失敗からチップへ切り替わる）。
 * 内側にスクロール枠は持たず、右パネル（PC は右の列・SP は全画面詳細）と一緒にスクロールする
 */
export function CollectedArticleTab({ item, resolved, resolvedError }: Props) {
  // psd / clip を受けるのは画像の束だけなので、それが無い採録は詳細を取らずに要約で描く
  const needsDetail = item.fileSetGroups.some((g) => g.kind === 'images');
  const { detail, settled } = useCollectedFilesDetail(needsDetail ? item.id : null);
  const sets = useMemo(
    () => buildCollectedDialogFileSets(item.id, detail?.groups ?? item.fileSetGroups),
    [item.id, detail, item.fileSetGroups]
  );

  if (resolvedError !== null) {
    return <p className='text-xs text-destructive'>{resolvedError}</p>;
  }
  if (resolved === null || resolved.collected.id !== item.id || (needsDetail && !settled)) {
    return <p className='text-sm text-muted-foreground'>本文を読み込んでいます…</p>;
  }
  return <CollectedArticlePreview body={resolved.articleBody ?? ''} sets={sets} />;
}
