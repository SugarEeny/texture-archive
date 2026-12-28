import type { PrismaClient } from '../prismaClient';

/**
 * 候補ペアに出てくる作品の表示情報を読む。
 *
 * 母集団のクエリでは id と種別しか取らない（数万件になるため）。ファイル数や
 * 合計サイズのような重い集計は、候補が確定してから必要なぶんだけ引く。
 */

export interface ContentBrief {
  id: number;
  title: string;
  contentTypeId: string;
  platformId: number | null;
  platformName: string | null;
  /**
   * `/api/media/<id>/thumbnail`。サムネ未設定は null。
   * **URL の組み立てはここで一度だけ行う。** 消費側（候補一覧・却下一覧）で
   * やると片方が付け忘れて、そちらだけ絵が出ないことが起きる。
   * 内部の実パスは API に出さない。
   */
  thumbnailUrl: string | null;
  createdAt: Date;
  fileCount: number;
  /**
   * ファイルの合計バイト数。**「どちらを実体の残す側にするか」の初期選択に使う**
   * （大きい方＝高画質版を残す）。BigInt のままだと JSON にできないので number で返す。
   */
  totalBytes: number;
  /** ContentFile.length の合計。画像系はページ数、動画・音声はミリ秒 */
  totalLength: number;
}

export async function loadPairBriefs(
  db: PrismaClient,
  ids: readonly number[]
): Promise<Map<number, ContentBrief>> {
  const out = new Map<number, ContentBrief>();
  if (ids.length === 0) return out;

  const rows = await db.content.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      title: true,
      contentTypeId: true,
      platformId: true,
      thumbnailPath: true,
      createdAt: true,
      platform: { select: { name: true } },
      contentFiles: { select: { fileSize: true, length: true } }
    }
  });

  for (const r of rows) {
    let totalBytes = 0;
    let totalLength = 0;
    for (const f of r.contentFiles) {
      // 未記録は 0 として足す。合計が過大に出るより過小に出るほうが安全
      if (f.fileSize !== null) totalBytes += Number(f.fileSize);
      if (f.length !== null) totalLength += f.length;
    }
    out.set(r.id, {
      id: r.id,
      title: r.title,
      contentTypeId: r.contentTypeId,
      platformId: r.platformId,
      platformName: r.platform?.name ?? null,
      thumbnailUrl: r.thumbnailPath === null ? null : `/api/media/${r.id}/thumbnail`,
      createdAt: r.createdAt,
      fileCount: r.contentFiles.length,
      totalBytes,
      totalLength
    });
  }
  return out;
}
