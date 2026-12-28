/**
 * 「このアプリについて」で見せるライセンスの一覧。ビルド時に `scripts/licenses/` が作り、
 * `src/services/licenses.ts` が読む。両側がこの型を import する（写さない）。
 */
export interface LicenseEntry {
  name: string;
  /** 分からないもの（Docker のイメージに入る Alpine のパッケージなど）は null */
  version: string | null;
  license: string;
  /** 配布元 */
  url: string;
  /** 全文のファイル名（拡張子なし）。全文を持たないものは null */
  textId: string | null;
}

export interface LicenseIndex {
  /** このアプリ自身のライセンスの全文 */
  appTextId: string;
  /** 同梱・別プログラム（手書きの一覧） */
  bundled: LicenseEntry[];
  /** npm のパッケージ（node_modules から自動で集める） */
  packages: LicenseEntry[];
}

/** 配信する場所。`assets/` の下なら、無いファイルを index.html で受けずに 404 になる */
export const LICENSES_PATH = '/assets/licenses';
