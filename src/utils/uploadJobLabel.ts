// StepCode はサーバー定義をそのまま使う（src/types/dashboard.ts などと同じ作法）。
// 手書きで写していたときに fingerprinting の追加が漏れ、STEP_LABEL に無いキーが
// 来て `undefined(...)` となり、一覧が丸ごとエラー画面になった。
// import すれば Record<StepCode, …> がキーの不足を型エラーで教えてくれる。
import type { StepCode } from '../../server/helpers/finalizeStream';

export type { StepCode };

export interface FinalizeProgress {
  step: StepCode;
  done?: number;
  total?: number;
  slotOrdinal: number;
  slotCount: number;
}

export interface JobLabelInput {
  status: string;
  progress: number;
  finalizeProgress?: FinalizeProgress | null;
}

const STEP_LABEL: Record<StepCode, (done?: number, total?: number) => string> = {
  saving: () => 'ファイル保存中…',
  archiving: () => 'アーカイブ中…',
  hashing: (done, total) =>
    done != null && total != null ? `ハッシュ計算中 ${done}/${total}…` : 'ハッシュ計算中…',
  pdf_saving: () => 'PDF 保存中…',
  pdf_analyzing: () => 'ページ解析中…',
  thumbnail: () => 'サムネイル作成中…',
  rebuilding: () => 'ページ再構築中…',
  fingerprinting: () => '指紋計算中…',
  diff_grouping: () => '差分グループ作成中…',
  finalizing: () => '仕上げ中…'
};

function buildStepLabel(fp: FinalizeProgress): string {
  // 知らない step でも落ちないようにする。この関数は ContentCard の描画中に
  // 呼ばれるので、undefined を呼ぶと TypeError で描画が止まり、
  // アップロード中は一覧が丸ごとエラー画面になる
  const make = STEP_LABEL[fp.step] as ((done?: number, total?: number) => string) | undefined;
  const base = make ? make(fp.done, fp.total) : '仕上げ中…';
  return fp.slotCount > 1 ? `スロット ${fp.slotOrdinal}/${fp.slotCount} · ${base}` : base;
}

export function buildJobLabel(input: JobLabelInput): string {
  const { status, progress, finalizeProgress } = input;
  switch (status) {
    case 'pending':
      return '待機中';
    case 'uploading':
      return `アップロード中 ${progress}%…`;
    case 'paused':
      return '一時停止中';
    case 'awaiting_resume':
      return 'ファイル再選択待ち';
    case 'failed':
      return '失敗';
    case 'finalizing':
      return finalizeProgress ? buildStepLabel(finalizeProgress) : '仕上げ中…';
    default:
      return '';
  }
}

/** finalize の hashing 工程で done/total が揃っているとき確定バーを使う */
export function isDeterminate(input: JobLabelInput): boolean {
  return (
    input.status === 'finalizing' &&
    input.finalizeProgress?.step === 'hashing' &&
    input.finalizeProgress.total != null
  );
}

// ---- NDJSON ストリームのイベント型（サーバー側 FinalizeEvent の鏡） ----
export type FinalizeProgressEvent = {
  type: 'progress';
  step: StepCode;
  done?: number;
  total?: number;
  slotOrdinal: number;
  slotCount: number;
};

export type FinalizeResultEvent =
  | { type: 'result'; success: true; path: string; variantIds: { slotIndex: number; id: number }[] }
  | { type: 'result'; success: false; error: string; step?: StepCode };

export type FinalizeStreamEvent = FinalizeProgressEvent | FinalizeResultEvent;
