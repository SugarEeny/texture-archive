import type { FinalizeEmit, StepCode } from '../finalizeStream';

/** 取り込みの 1 作品の中の段階。確定処理の段階に、取り込みだけの段階を足したもの */
type ImportStage = StepCode | 'copying' | 'checking';

const STAGE_TEXT: Record<ImportStage, string> = {
  copying: 'ファイルをコピーしています',
  checking: 'ファイルを検査しています',
  saving: 'ファイルを保存しています',
  archiving: 'cbz にまとめています',
  hashing: '画像を解析しています',
  pdf_saving: 'PDF を保存しています',
  pdf_analyzing: 'PDF を解析しています',
  thumbnail: '表紙を作っています',
  fingerprinting: '重複を見つけるための情報を作っています',
  diff_grouping: '差分グループを作っています',
  rebuilding: 'ページを作り直しています',
  finalizing: '仕上げています'
};

export type ReportStage = (stage: ImportStage, done?: number, total?: number) => void;

/**
 * 「作品名: 画像を解析しています（45 / 150）」の形で知らせる。
 * 進み具合の数は作品の単位なので、ページの多い作品の間はこの文だけが動く。
 */
export function createStageReporter(
  title: string,
  onProgress: ((detail: string) => void) | undefined
): ReportStage {
  return (stage, done, total) => {
    const count =
      done === undefined || total === undefined
        ? ''
        : `（${done.toLocaleString()} / ${total.toLocaleString()}）`;
    onProgress?.(`${title}: ${STAGE_TEXT[stage]}${count}`);
  };
}

/** 確定処理の進捗を、同じ形の文で出す */
export function emitTo(report: ReportStage): FinalizeEmit {
  return (event) => {
    if (event.type === 'progress') report(event.step, event.done, event.total);
  };
}
