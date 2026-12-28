import type { RequestHandler } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { categorizeTransfer } from '../helpers/stats/transferCategory';
import { logger } from '../helpers/logger';

/**
 * 通信量の計測。全 `/api` レスポンスの送信バイトを「時間 × カテゴリ × 方向」で集計する。
 *
 * **`res.write` / `res.end` を包まない**。ラッパー方式は戻り値を落とすと
 * `storeZip.ts` の pipeline が drain を永久に待って複数ファイル ZIP が固まり、
 * `streamFile.ts` / send の `pipe` も pause しなくなって数GB 動画が Node 側に積まれる。
 * ここでは `res.on('finish'|'close')` でソケットの累積バイト差分を取るので、
 * 構造的に backpressure へ干渉しない（down はヘッダ分も含むぶん実転送量に近い）。
 *
 * アップロードも同じ場所で測る。`/api/upload-plain`（Safari 用の非 TUS 経路）は
 * tusd フックでは拾えないため。ただし up は**ソケット差分ではなく `Content-Length`** を採る
 * （このミドルウェアへ来る時点で Node が既にボディを読み終えていることがあり、差分が 0 になる）。
 * `req.on('data')` は使わない — flowing モードに入り、後段の `requireAuth` の await 中に
 * 流れたチャンクが `uploadPlain.ts` の `req.pipe` や TUS プロキシに届かず 422 になる。
 *
 * 集計はメモリ上の Map に積み、一定間隔で DB へ流す（リクエストごとに DB を叩かない）。
 */

/** 認証前・tusd・静的配信などシステム由来の行に使うセンチネル。schema 側の @default と揃える */
export const SYSTEM_USER_ID = '-';

const FLUSH_INTERVAL_MS = 30_000;

interface Bucket {
  hourStart: Date;
  userId: string;
  category: string;
  direction: 'down' | 'up';
  bytes: number;
  requests: number;
}

/** キー: `${hourStartEpoch}|${userId}|${category}|${direction}` */
let pending = new Map<string, Bucket>();
let timer: ReturnType<typeof setInterval> | null = null;

function add(b: Omit<Bucket, 'requests'> & { requests: number }): void {
  const key = `${b.hourStart.getTime()}|${b.userId}|${b.category}|${b.direction}`;
  const cur = pending.get(key);
  if (cur) {
    cur.bytes += b.bytes;
    cur.requests += b.requests;
    return;
  }
  pending.set(key, { ...b });
}

/**
 * 溜まった分を DB へ流す。DB 行そのものを累積器にする（`increment`）ので、
 * プロセスを再起動しても同じ時間バケットの続きから積み上がる。
 */
export async function flushTransferMeter(db: PrismaClient): Promise<void> {
  if (pending.size === 0) return;
  const entries = [...pending.values()];
  // 先に空にする。DB 待ちの間に来たリクエストは次の flush へ回る（二重計上を作らない）
  pending = new Map();
  try {
    await db.$transaction(
      entries.map((e) =>
        db.transferHourly.upsert({
          where: {
            hourStart_userId_category_direction: {
              hourStart: e.hourStart,
              userId: e.userId,
              category: e.category,
              direction: e.direction
            }
          },
          create: {
            hourStart: e.hourStart,
            userId: e.userId,
            category: e.category,
            direction: e.direction,
            bytes: BigInt(e.bytes),
            requests: e.requests
          },
          update: {
            bytes: { increment: BigInt(e.bytes) },
            requests: { increment: e.requests }
          }
        })
      )
    );
  } catch (e) {
    // 計測は付随機能なので、書き込みに失敗しても本体の配信は止めない
    logger.error('transferMeter', 'Failed to write transfer usage', e);
  }
}

/**
 * 溜まっている分を**書かずに**捨てる。DB を差し替える（復元）直前に呼ぶ —
 * 旧 DB の期間に測った通信量を復元先へ upsert させない。flush はしない
 */
export function discardPendingTransfer(): void {
  pending = new Map();
}

/** テスト用。溜まっている分を捨て、タイマーも止める */
export function resetTransferMeterForTest(): void {
  discardPendingTransfer();
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** その瞬間が属する毎正時（UTC）。日への畳み込みは集計時に行う */
function hourBucketOf(epochMs: number): Date {
  return new Date(Math.floor(epochMs / 3_600_000) * 3_600_000);
}

export function createTransferMeter(db: PrismaClient): RequestHandler {
  if (!timer) {
    timer = setInterval(() => {
      void flushTransferMeter(db);
    }, FLUSH_INTERVAL_MS);
    // テスト・CLI がこのタイマーで終了できなくならないようにする
    timer.unref?.();
  }

  return (req, res, next) => {
    // keep-alive では1本のソケットを複数リクエストが使い回すため、差分で測る
    const socket = req.socket;
    const startWritten = socket.bytesWritten;
    const startRead = socket.bytesRead;
    // **入場時に控える**。Express は mount ごとに req.url を書き換えてハンドラを抜けると戻すので、
    // finish の中で req.path を読むと '/api' プレフィックス付きに戻っていてカテゴリ判定が全て api に落ちる
    const category = categorizeTransfer(req.path);
    // アップロードは差分では測れない。ミドルウェアへ来る時点で Node が既にボディを
    // 読み終えていることがあり、その場合 bytesRead の差分が 0 になる
    const declaredUp = Number(req.headers['content-length'] ?? 0);
    let recorded = false;

    const record = () => {
      // finish と close の両方が飛ぶので先着1回だけ数える
      if (recorded) return;
      recorded = true;

      // バケットは flush 時刻ではなく応答completed時刻で決める
      //（30秒 flush が毎正時をまたぐと隣の時間へ混ざる）
      const hourStart = hourBucketOf(Date.now());
      // userId は**ここで**読む。入場時点では requireAuth より前なので未確定で、
      // 早く読むと認証済みのリクエストまで全部システム行に落ちる
      const userId = req.user?.id ?? SYSTEM_USER_ID;

      const down = socket.bytesWritten - startWritten;
      // Content-Length があればそれを信じ、chunked（宣言なし）だけ差分にフォールバックする
      const up = declaredUp > 0 ? declaredUp : socket.bytesRead - startRead;
      if (down > 0)
        add({ hourStart, userId, category, direction: 'down', bytes: down, requests: 1 });
      if (up > 0) add({ hourStart, userId, category, direction: 'up', bytes: up, requests: 1 });
    };

    res.on('finish', record);
    res.on('close', record);
    next();
  };
}
