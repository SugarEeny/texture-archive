-- 作品形式「ゲーム」を廃止し、既存の作品は「その他ファイル」へ移す（既存インストール向け）。
-- 新規インストールは server/config/masterData.ts から入る（game は載らない）。表が空なら何も起きない。
-- contents.content_type_id は ON DELETE RESTRICT なので、付け替えてから content_types を消す。
UPDATE "contents" SET "content_type_id" = 'files' WHERE "content_type_id" = 'game';

-- FK を持たない文字列の参照（履歴・統計・取り込みの対応表）も追従させる
UPDATE "view_sessions" SET "content_type_id" = 'files' WHERE "content_type_id" = 'game';
UPDATE "upload_tasks" SET "content_type_id" = 'files' WHERE "content_type_id" = 'game';
UPDATE "site_term_aliases" SET "target_id" = 'files' WHERE "kind" = 'workFormat' AND "target_id" = 'game';

DELETE FROM "archive_type_assignments" WHERE "content_type_id" = 'game';
DELETE FROM "content_types" WHERE "id" = 'game';
