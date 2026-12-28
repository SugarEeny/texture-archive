-- 作品形式「画像」に psd / clip を追加する（既存インストール向け）。
-- archive_types が空の DB（新規インストールの migrate deploy 直後）には入れない。
-- 入れるとテーブルが空でなくなり、起動時のブートストラップ（空のときだけ投入）が
-- 他の全形式の投入を飛ばしてしまう。新規インストールは server/config/masterData.ts から入る。
INSERT OR IGNORE INTO "archive_types" ("id", "name")
  SELECT 'psd', 'Photoshop (PSD)' WHERE EXISTS (SELECT 1 FROM "archive_types");
INSERT OR IGNORE INTO "archive_types" ("id", "name")
  SELECT 'clip', 'CLIP STUDIO PAINT' WHERE EXISTS (SELECT 1 FROM "archive_types");

-- 参照先が揃っているときだけ入れる（OR IGNORE は FK 違反を握りつぶさない）
INSERT OR IGNORE INTO "archive_type_assignments" ("content_type_id", "archive_type_id", "is_default")
  SELECT 'image', 'psd', 1
  WHERE EXISTS (SELECT 1 FROM "content_types" WHERE "id" = 'image')
    AND EXISTS (SELECT 1 FROM "archive_types" WHERE "id" = 'psd');
INSERT OR IGNORE INTO "archive_type_assignments" ("content_type_id", "archive_type_id", "is_default")
  SELECT 'image', 'clip', 1
  WHERE EXISTS (SELECT 1 FROM "content_types" WHERE "id" = 'image')
    AND EXISTS (SELECT 1 FROM "archive_types" WHERE "id" = 'clip');
