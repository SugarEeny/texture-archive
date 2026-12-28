-- 作品形式「記事」（ファイルを持たない作品）を追加する（既存インストール向け）。
-- content_types が空の DB（新規インストールの migrate deploy 直後）には入れない。
-- 入れるとテーブルが空でなくなり、起動時のブートストラップ（空のときだけ投入）が
-- 他の全形式の投入を飛ばしてしまう。新規インストールは server/config/masterData.ts から入る。
-- archive_type_assignments には行を足さない（as-is を付けると全拡張子の候補に出てしまう）。
INSERT OR IGNORE INTO "content_types" ("id", "name")
  SELECT 'article', '記事' WHERE EXISTS (SELECT 1 FROM "content_types");
