import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * DB 差し替え（復元）の間、新規リクエストを断って進行中のリクエストが捌けるのを待つゲート。
 *
 * 復元は SQLite ファイルを丸ごと入れ替えるため、差し替えの瞬間に他のリクエストが
 * 同じ接続でクエリを打つと壊れた状態を読む/書く恐れがある。方針は「閉める→
 * 進行中のリクエストが捌けるのを待つ→ファイルを差し替える→開ける」で、
 * このクラスは前半（閉める・数える・待つ）だけを担当する。差し替え本体は `restoreDatabase.ts`。
 */
export class RestoreGate {
  private closed = false;
  private count = 0;
  /** in-flight が 0 になった瞬間に呼ばれる待ち手。drain のたびに積む */
  private waiters: Array<() => void> = [];

  get isClosed(): boolean {
    return this.closed;
  }

  /** 数えているリクエスト数（テスト・ログ用） */
  get inFlight(): number {
    return this.count;
  }

  /** 閉じる。既に閉じていれば false（= 別の復元が進行中）。開いていれば閉じて true */
  close(): boolean {
    if (this.closed) return false;
    this.closed = true;
    return true;
  }

  open(): void {
    this.closed = false;
  }

  private release(): void {
    this.count -= 1;
    if (this.count > 0) return;
    // 0 になった瞬間に待ち手全員へ通知する（ポーリングしない）
    const pending = this.waiters;
    this.waiters = [];
    for (const notify of pending) notify();
  }

  /**
   * in-flight が 0 になったら true。timeoutMs 以内に 0 にならなければ false
   * （ゲートは閉じたまま。開けるかどうかは呼び出し側が決める＝ここでは触らない）。
   */
  async drain(timeoutMs: number): Promise<boolean> {
    if (this.count === 0) return true;
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.waiters = this.waiters.filter((w) => w !== onZero);
        resolve(false);
      }, timeoutMs);
      const onZero = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(true);
      };
      this.waiters.push(onZero);
    });
  }

  /**
   * Express ミドルウェア。
   *
   * 復元の口そのもの（`isRestoreRequest`）は `exempt` で数えずに素通しする想定
   * （自分で自分の in-flight を待つと `drain` が永遠に解決しない）。
   */
  middleware(options: { exempt: (req: Request) => boolean }): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
      if (options.exempt(req)) {
        next();
        return;
      }
      if (this.closed) {
        res.status(503).json({ error: '復元中です。しばらく待ってからやり直してください' });
        return;
      }
      this.count += 1;
      // 正常終了でもクライアント切断でも 1 回だけ発火する（`res.once` なので二重登録にならない）。
      // `server/routes/export.ts` の一時ディレクトリ後始末と同じ理由で 'close' を使う
      res.once('close', () => this.release());
      next();
    };
  }
}

/**
 * 復元の口そのものかどうか。`RestoreGate.middleware` の `exempt` に渡す想定。
 *
 * `req.path` は `app.use('/api', ...)` の内側で見るためプレフィックス `/api` は付かない
 * （`server/index.ts` の他ミドルウェアと同じ前提）。一覧・ダウンロードのルート（`routes/backups.ts`）が
 * `/backups` や `/backups/:name` も使うため、`restore` サフィックスまで見て絞る。
 */
export function isRestoreRequest(req: Pick<Request, 'method' | 'path'>): boolean {
  if (req.method !== 'POST') return false;
  return /^\/backups\/([^/]+\/)?restore$/.test(req.path);
}
