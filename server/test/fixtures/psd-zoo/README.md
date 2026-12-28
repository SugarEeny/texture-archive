# psd-zoo フィクスチャ（出典・ライセンス）

- 出典: [signal-slot/psd-zoo](https://github.com/signal-slot/psd-zoo)
- ライセンス: CC0 1.0 Universal（`LICENSE` を参照。psd-zoo リポジトリ全体が CC0）
- 取得した commit: `0b9f18887cde1e7edb286928f198786c5adf064a`（2026-02-14）

psd-zoo は Photoshop が実際に書き出した psd の集まりで、各カテゴリの `.psd` 本体と
Photoshop 自身が書き出した確認用 `.png`（統合画像相当）がペアで入っている。
**このリポジトリでは `.png` は取り込んでいない**（`docs/architecture.md` /
psd 第2段の計画どおり、正解は `.png` ではなく **psd 内の統合画像
（`imageResources.versionInfo.hasRealMergedData` が真の場合に保存されている、
Photoshop が書いたマージ済みビットマップ）** を使うため。同梱 png は書き出し設定
（色域・ガンマ等）によって psd 内の統合画像と一致しないことがあり、正解として使わない）。

## 取り込んだファイル

- `blend_mode/`: `blend_mode` カテゴリから、レイヤーの描画モード1つずつを検証する
  psd（26 個）。**除外**: `dissolve.psd`（Photoshop 固有の非公開なディザパターンに
  依存し `psdBlendModes.ts` の対象外 — 手順4の完了報告を参照）、
  `blend_interior_effects.psd`（レイヤー効果を使用。効果は対象外）
- `group/`: `group` カテゴリから、グループ・入れ子・pass through・グループ不透明度・
  クリッピング（`blend_clipped.psd`、手順6b）を検証する psd（16 個）。**除外**:
  `with_vector_mask.psd`（ベクトルマスクを使用。ラスタマスクのみ対応する本実装の対象外）
- `mask/`: `mask` カテゴリから、クリッピングの連鎖・ラスタのレイヤーマスク
  （density・disabled・positionRelativeToLayer・複数マスク）を検証する psd（9 個、
  手順6b）。**除外**:
  - `feather.psd`: マスクの縁のぼかし（`userMaskFeather`）は対象外。ag-psd は
    数値を保持するだけでぼかし処理をせず（実測確認済み — 取り込んだ実物ファイルでも
    保存されているマスク画素の境界は完全にハードエッジのまま）、ぼかしを再現するには
    こちら側で Gaussian blur 等を実装する必要があり v1 では行わない。
    `psdLayerCompositor.zoo.test.ts` に、S と PS の差が意図どおり許容差を超えることを
    確認する専用テストがある（同ファイルは cross-check の対象からは外す）
  - `multiple_masks.psd`: ラスタのレイヤーマスクに加えベクターマスクも使用。
    ベクターマスクは対象外のため、たまたま S と PS が数値上一致しても対象から外す
- `adjustment/`: `adjustment` カテゴリから、調整レイヤーが `renderable:false` になる
  ことを実データで確認する psd（2 個、手順7a。`brightness.psd`・`curves.psd`、
  いずれも Background + Base + 調整レイヤー1枚のシンプルな構成）。
  **調整レイヤーの色調補正そのものは実装しない**（v1 の対象外）ため、
  S と PS の一致は測らず、`buildPsdLayerModel` の `renderable` フィールドが
  正しく `false` になることだけを確認する

容量は手順6a〜7aの合計で約2.1MB（予算3MB程度に収まっている）。
