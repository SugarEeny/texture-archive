/**
 * 用途別バケットの表示定義。
 * 新しい保存先が増えたらここに 1 行足せば、バー・凡例・一覧すべてに反映される。
 */
export interface BucketLabel {
  label: string;
  description: string;
  /** 積み上げバーの塗り。ライト/ダーク両方で判別できる彩度を選ぶ */
  colorClass: string;
}

export const BUCKET_LABELS: Record<string, BucketLabel> = {
  contents: {
    label: '作品データ',
    description: '本編ファイルとサムネイル',
    colorClass: 'bg-sky-500'
  },
  cachePage: {
    label: 'ページキャッシュ',
    description: 'ビューアーで生成した画像。削除しても再表示時に作り直される',
    colorClass: 'bg-violet-500'
  },
  staging: {
    label: 'アップロード中間ファイル',
    description: '取り込み処理の作業領域。失敗すると残ることがある',
    colorClass: 'bg-amber-500'
  },
  transcode: {
    label: 'トランスコード一時ファイル',
    description: '動画再生用の変換データ',
    colorClass: 'bg-emerald-500'
  },
  tusdUploads: {
    label: 'アップロード受信中',
    description: '転送中のファイル',
    colorClass: 'bg-rose-500'
  },
  other: {
    label: 'その他',
    description: '設定ファイル・データベース・アイコンなど',
    colorClass: 'bg-slate-400'
  }
};

const FALLBACK: BucketLabel = {
  label: '不明',
  description: '',
  colorClass: 'bg-slate-400'
};

export function bucketLabel(id: string): BucketLabel {
  return BUCKET_LABELS[id] ?? FALLBACK;
}
