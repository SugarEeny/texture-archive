// 作品ファイルの表示名。**元の名前（`originalName`。採録から取り込んだ音声・動画・その他だけが持つ）を
// 保存名（`fileName` = ディスク上の `0001.mp3`）より優先する**。進捗・しおり・プレイリスト・キューの鍵は
// 保存名のままなので、鍵として使うときはここを通さず `fileName` を直接使う。

export interface FileNameSource {
  originalName?: string | null;
  fileName?: string | null;
}

/** 空文字・空白だけの値は「無い」とみなす（値そのものは加工せず返す） */
const filled = (v: string | null | undefined): string | null => (v?.trim() ? v : null);

/** 元の名前 → 保存名。どちらも無ければ null（呼び出し側が「ファイル N」などへ落とす） */
export function fileDisplayName(file: FileNameSource): string | null {
  return filled(file.originalName) ?? filled(file.fileName);
}
