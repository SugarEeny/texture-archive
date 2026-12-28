import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { collectedEnvelopeSchema } from '../../helpers/inbox/collectedSchema';
import { saveCollected } from '../../helpers/inbox/saveCollected';
import { declareFileSets } from '../../helpers/inbox/files/declareFileSets';
import { declareFileSet, type DeclareFileSetDeps } from '../../helpers/inbox/files/declareFileSet';
import {
  saveCollectedThumbnail,
  validateCollectedThumbnail
} from '../../helpers/inbox/collectedThumbnail';
import { findLinkedContents, linkedContentOf } from '../../helpers/inbox/linkedContents';
import { parsePage, parsePageSize } from './paging';
import { COLLECTED_SELECT, parseCollectedId, toCollectedDto } from './collectedDto';
import {
  applyLinkedFilter,
  buildCollectedWhere,
  buildCollectedPopulationWhere,
  collectedOrderBy,
  computeCollectedCounts,
  parseCollectedSort
} from './collectedQuery';

/**
 * 採録（商品ページの姿）の投函と読み出し。
 *
 * 認可は呼び出し元（`index.ts` の `router.use('/inbox', createRequireAdmin())`）が
 * まとめて掛けている。ここでハンドラごとに貼らないのは、GET が writeGuard を
 * 素通りするため「読み出しを塞げるのはルータ先頭だけ」という事情があるから。
 *
 * `declareFileSetDeps` はテストで `declareFileSet` のディスク空き判定
 * （`getFreeBytes`）を固定値へ差し替えるための注入口（`index.ts` から橋渡しされる）。
 */
export function registerCollectedRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string,
  declareFileSetDeps: Partial<DeclareFileSetDeps> = {}
) {
  router.post(
    '/inbox/collected',
    asyncHandler(async (req, res) => {
      const parsed = collectedEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        // issues をそのまま返す。送り主は人ではなく拡張のサイトモジュールなので、
        // 「どの項目がなぜ弾かれたか」が機械可読で返らないと直しようがない
        throw new HttpError(400, '採録の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }

      const envelope = parsed.data;

      // **DB へ書く前に外部入力を全部弾く。** 画像の検証を保存の後ろでやると、
      // 壊れた画像に 400 を返しながら採録行だけが残る。しかもそれが上書きだった場合、
      // payload は新しいのに絵は古いままの行になる（下で 'kept' のときに避けている
      // 「メタデータと絵の出所がずれた行」を、こちらの経路で作ってしまう）
      const thumbnail =
        envelope.thumbnail !== undefined ? validateCollectedThumbnail(envelope.thumbnail) : null;

      const result = await saveCollected(db, envelope);

      // サムネイルは行を書いた時だけ保存する。'kept'（壊れた採録を捨てた）ときに
      // 画像だけ差し替えると、メタデータと絵の出所がずれた行ができる
      if (thumbnail !== null && result.outcome !== 'kept') {
        const thumbnailPath = await saveCollectedThumbnail(
          dataDir,
          result.platformId,
          result.externalId,
          thumbnail
        );
        await db.collectedMetadata.update({
          where: { id: result.id },
          data: { thumbnailPath }
        });
      }

      // 実体ファイルの宣言があるときだけ束を用意する。無い封筒の応答は今までと完全に同じ
      // （`files` キー自体を出さない）
      // オブジェクトで宣言したときの応答は今までと同じ。配列なら応答の files も配列
      // （宣言と同じ順に `{ kind, outcome, setId?, remaining? }`）
      const base = {
        collectedId: result.id,
        outcome: result.outcome,
        collectedAt: envelope.collectedAt
      };
      const files =
        envelope.files === undefined
          ? undefined
          : Array.isArray(envelope.files)
            ? await declareFileSets(
                db,
                dataDir,
                { ...base, files: envelope.files },
                declareFileSetDeps
              )
            : await declareFileSet(
                db,
                dataDir,
                { ...base, files: envelope.files },
                declareFileSetDeps
              );

      // 新規だけ 201。上書き（updated）と据え置き（kept）は既存行を指すので 200。
      // 拡張は outcome を見て「投函したが採用されなかった」を検知できる
      res
        .status(result.outcome === 'created' ? 201 : 200)
        .json(files !== undefined ? { ...result, files } : result);
    })
  );

  // 認可はルータ先頭の router.use で済んでいる（一覧・単品とも admin 限定）
  router.get(
    '/inbox/collected',
    asyncHandler(async (req, res) => {
      // 不正な sort は他の作業（クエリ発行）の前に弾く
      const sort = parseCollectedSort(req.query.sort);
      const where = await applyLinkedFilter(db, buildCollectedWhere(req.query), req.query.linked);
      // counts は「今の絞り込み（linked/broken）を無視した母集団」で数える。同じ
      // platform/q の組み立てを list 側（buildCollectedWhere）と共有し、片方だけ
      // 直して母集団の定義がずれる事故を避ける
      // countOnly=1 は件数だけ返す（帯の「新着あり」判定用）。items / counts は組み立てない
      if (req.query.countOnly === '1') {
        res.json({ total: await db.collectedMetadata.count({ where }) });
        return;
      }
      const populationWhere = buildCollectedPopulationWhere(req.query);
      const page = parsePage(req.query.page);
      const pageSize = parsePageSize(req.query.pageSize);

      // 件数・本体・4択バッジの内訳は互いに独立なので並列に投げる
      const [total, rows, counts] = await Promise.all([
        db.collectedMetadata.count({ where }),
        db.collectedMetadata.findMany({
          where,
          select: COLLECTED_SELECT,
          orderBy: collectedOrderBy(sort),
          skip: (page - 1) * pageSize,
          take: pageSize
        }),
        computeCollectedCounts(db, populationWhere)
      ]);
      // ページ分の作品はまとめて1クエリで引き、鍵の Map で行に添える（行ごとに引かない）
      const linked = await findLinkedContents(db, rows);

      res.json({
        items: rows.map((row) => toCollectedDto(row, linkedContentOf(linked, row))),
        total,
        page,
        pageSize,
        counts
      });
    })
  );

  router.get(
    '/inbox/collected/:id',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      const row =
        id === null
          ? null
          : await db.collectedMetadata.findUnique({ where: { id }, select: COLLECTED_SELECT });
      if (!row) throw new HttpError(404, '採録が見つかりません');
      const linked = await findLinkedContents(db, [row]);
      res.json(toCollectedDto(row, linkedContentOf(linked, row)));
    })
  );
}
