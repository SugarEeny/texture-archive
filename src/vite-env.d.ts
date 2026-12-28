interface ImportMetaEnv {
  /** `v` で始まるタグ。タグの無いビルドでは空（scripts/licenses/aboutPlugin.ts が埋め込む） */
  readonly VITE_APP_VERSION?: string;
  readonly VITE_APP_COMMIT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
