// フロント（src/services/api）も import する型だけのファイル。server の他モジュール（Express の
// Request 拡張など）を引き込むと front の tsc が壊れるので、import は 1 つも持たない。

/** 統合で消えたタグの引き継ぎ先（TagRedirect）。分割された場合 to は複数 */
export interface TagFilterRedirect {
  fromId: number;
  fromTitle: string;
  to: { id: number; title: string }[];
}

/** 統合で消えたプラットフォームの引き継ぎ先（PlatformRedirect）。常に 1 件 */
export interface PlatformFilterRedirect {
  fromId: number;
  fromName: string;
  to: { id: number; name: string };
}

/** フロント（src/services/api）もこの型を import する */
export interface FilterRedirectsResponse {
  tags: TagFilterRedirect[];
  platforms: PlatformFilterRedirect[];
}
