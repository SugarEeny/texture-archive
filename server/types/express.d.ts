// createRequireAuth ミドルウェアが Request に載せる認証情報の型拡張。
// req.cookies は cookie-parser (@types/cookie-parser) が提供する。
declare global {
  namespace Express {
    interface Request {
      user?: { id: string; username: string; role: string };
      session?: { id: string };
      /** createAccessScope が載せる視聴制限のスコープ（server/helpers/contentScope.ts） */
      scope?: import('../helpers/contentScope').AccessScope;
      /**
       * createApiKeyAuth が載せる API キーの情報（server/middleware/apiKeyAuth.ts）。
       * **これが無い = Cookie セッション**であり、その場合スコープ判定は行わない
       * （既存 UI はフル権限のまま）。
       */
      apiKey?: {
        id: string;
        scopes: import('../helpers/apiScopes').ApiScope[];
        /** ヘッダー経由か、GET 限定のクエリ経由か */
        via: 'header' | 'query';
      };
    }
  }
}

export {};
