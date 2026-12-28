// フロント（src/services/api）も import する型だけのファイル。server の他モジュール（Express の
// Request 拡張など）を引き込むと front の tsc が壊れるので、import は 1 つも持たない。

/** 作品の種類（Platform.type と同じ 3 値） */
export type ContentKind = 'purchase' | 'subscription' | 'social_media';

/** 持ち主・作者の指定。id があればそれ、無ければ名前で解決（未存在なら作る） */
export interface KindChangeRef {
  id?: number | null;
  name?: string;
}

/**
 * 作品の種類を付け替える POST /api/contents/:id/kind のボディ。`to` で形が分かれる。
 * platformId: 省略 = 今のサイトのまま / null = 未設定にする（購入、または元が未設定のときのみ）
 */
export type KindChangeBody =
  | {
      to: 'purchase';
      platformId?: number | null;
      /** サークル（publisher）か作者（author）のどちらか片方だけ */
      owner: { publisher?: KindChangeRef; author?: KindChangeRef };
    }
  | {
      to: 'subscription';
      platformId?: number | null;
      author: KindChangeRef;
      /** 作者のプランだけ。省略 / null = プラン無し */
      planId?: number | null;
    }
  | {
      to: 'social_media';
      platformId?: number | null;
      author: KindChangeRef;
    };

export interface KindChangeResponse {
  id: number;
  /** 付け替えた先の種類（body.to と同じ） */
  platformType: ContentKind;
}
