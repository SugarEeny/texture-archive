// 音声ファイル1件分の埋め込みタグ（ID3 / Vorbis Comment / MP4 atom）をトラック単位で読む。
// ffprobe ではなく music-metadata を使うのは、タグキーがコンテナごとに揺れる
// （m4a の ©nam、Vorbis の大小文字、track が "3/12" 形式）のを正規化済みで受け取るため。
// フロントの src/utils/fileMetadata/extractAudioTags.ts と同じライブラリで挙動を揃える。

/** 音声ファイル1件分の埋め込みタグ（トラック単位）。取得できなかった項目は null */
export interface AudioFileTags {
  /** 曲名 */
  title: string | null;
  /** トラックのアーティスト（コンピレーションでは曲ごとに異なる） */
  artist: string | null;
  album: string | null;
  trackNo: number | null;
  discNo: number | null;
}

// music-metadata は重量ライブラリのため動的 import。モジュールレベルの Promise
// キャッシュで、トラック数分の import 解決が重複しないようにする
let parserPromise: Promise<typeof import('music-metadata')> | null = null;
const loadParser = () => (parserPromise ??= import('music-metadata'));

/** ファイル名由来のテキストと同様、保存前に NFC へ揃える */
const text = (v: string | undefined): string | null => v?.trim().normalize('NFC') || null;

/** 音声ファイルの埋め込みタグを読む。解析できない場合は null */
export async function readAudioTags(filePath: string): Promise<AudioFileTags | null> {
  try {
    const { parseFile } = await loadParser();
    const { common } = await parseFile(filePath, { skipCovers: true });
    return {
      title: text(common.title),
      artist: text(common.artist),
      album: text(common.album),
      trackNo: common.track?.no ?? null,
      discNo: common.disk?.no ?? null
    };
  } catch {
    return null;
  }
}
