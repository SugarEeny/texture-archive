import { useMemo } from 'react';
import type { ContentDetail } from '../../types/ui';
import { ErrorBanner } from '../common/ErrorBanner';
import { DetailInfoGrid } from './DetailInfoGrid';
import { DetailPriceRecordList } from './DetailPriceRecordList';
import { PriceRecordDeleteDialog } from './PriceRecordDeleteDialog';
import { DetailCreatorList } from './DetailCreatorList';
import { DetailTagList } from './DetailTagList';
import { usePriceRecordDeletion } from '../../hooks/usePriceRecordDeletion';

interface Props {
  content: ContentDetail;
}

/**
 * 「情報」タブ。基本情報・価格記録・関わった人・タグを受け持つ。
 *
 * 基本情報は長らく左の固定サイドにあったが、レールが作品そのもの（サムネ・操作・進捗）に
 * 絞られたのでここへ移した。
 *
 * **価格は2か所に出る**（承認済みデザイン案 A、2026-09-22）。基本情報グリッドのセルは
 * 「購入日 / 購入価格 + 定価の補足」という**要約**で、下の `DetailPriceRecordList` は
 * **1件ずつ操作できる実体**。design_system §7.7.2 の「同じ値を2か所に出さない」の例外で、
 * 要約だけだと消したい記録を名指しできず、一覧だけにすると一番よく見る値
 * （いくらで買ったか）が定位置から消える。同§に例外として明記してある。
 * `priceRecords` は非 admin には空配列で返る（formatContentDetail の canSeePurchase）ので、
 * その場合は一覧も基本情報の購入セルもまとめて出ない。
 *
 * **消した記録はこの階層で引く。** `useContentDetail` は再取得の口を持たず、消えた1行の
 * ために詳細全体（関連シリーズ・類似・バリアント）を引き直すのも重い。グリッドと一覧の
 * 両方へ同じ派生ビューを渡すのが要点で、**一覧側だけにローカル state を置くと、基本情報の
 * 「購入価格」セルが消えた記録を表示し続ける**。
 */
export function DetailOverviewTab({ content }: Props) {
  const deletion = usePriceRecordDeletion(content.id);
  const { deletedIds } = deletion;

  const view = useMemo(
    () =>
      deletedIds.size === 0
        ? content
        : {
            ...content,
            priceRecords: content.priceRecords.filter((record) => !deletedIds.has(record.id))
          },
    [content, deletedIds]
  );

  const hasAny =
    view.creatorList.length > 0 ||
    view.tags.length > 0 ||
    view.priceRecords.length > 0 ||
    !!view.seriesTitle ||
    !!view.platformName ||
    !!view.externalId ||
    !!view.url;

  if (!hasAny) {
    return <p className='text-sm text-muted-foreground'>表示できる情報がありません</p>;
  }

  return (
    <div className='space-y-10'>
      <ErrorBanner error={deletion.error} onDismiss={deletion.dismissError} />
      <DetailInfoGrid content={view} />
      <DetailPriceRecordList records={view.priceRecords} onRequestDelete={deletion.request} />
      {view.creatorList.length > 0 && <DetailCreatorList creators={view.creatorList} />}
      {view.tags.length > 0 && <DetailTagList tags={view.tags} />}
      <PriceRecordDeleteDialog
        open={deletion.target !== null}
        target={deletion.target}
        busy={deletion.busy}
        onConfirm={deletion.confirm}
        onCancel={deletion.cancel}
      />
    </div>
  );
}
