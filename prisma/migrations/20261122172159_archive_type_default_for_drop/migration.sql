-- ドロップ時に作品形式が自動で入るよう、拡張子ごとの既定（is_default）を見直す（既存インストール向け）。
-- 新規インストールは server/config/masterData.ts から入る。表が空なら何も起きない。
-- 既定は 1 つの拡張子に高々 1 つ。zip は形式が割れるので既定を付けない。
UPDATE "archive_type_assignments" SET "is_default" = 1
  WHERE ("content_type_id" = 'video' AND "archive_type_id" IN ('mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'm4v'))
     OR ("content_type_id" = 'voice' AND "archive_type_id" IN ('flac', 'wav', 'aac', 'ogg', 'wma', 'm4a', 'opus'))
     OR ("content_type_id" = 'novel' AND "archive_type_id" = 'txt')
     OR ("content_type_id" = 'manga' AND "archive_type_id" = 'pdf');

UPDATE "archive_type_assignments" SET "is_default" = 0
  WHERE ("content_type_id" = 'game' AND "archive_type_id" = 'zip')
     OR ("content_type_id" = 'audio' AND "archive_type_id" = 'mp3');
