-- DropIndex
DROP INDEX "image_hashes_content_id_file_index_entry_index_key";

-- DropIndex
DROP INDEX "image_hashes_p_hash_64_idx";

-- AlterTable
ALTER TABLE "content_files" ADD COLUMN "album_name" TEXT;
ALTER TABLE "content_files" ADD COLUMN "disc_no" INTEGER;
ALTER TABLE "content_files" ADD COLUMN "file_size" BIGINT;
ALTER TABLE "content_files" ADD COLUMN "frame_rate" REAL;
ALTER TABLE "content_files" ADD COLUMN "track_artist" TEXT;
ALTER TABLE "content_files" ADD COLUMN "track_no" INTEGER;
ALTER TABLE "content_files" ADD COLUMN "track_title" TEXT;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "image_hashes";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user',
    "disabled_at" DATETIME,
    "allow_unrated_content" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "user_maturity_allows" (
    "user_id" TEXT NOT NULL,
    "maturity_rating_id" TEXT NOT NULL,

    PRIMARY KEY ("user_id", "maturity_rating_id"),
    CONSTRAINT "user_maturity_allows_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_maturity_allows_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "user_favorite_creators" (
    "user_id" TEXT NOT NULL,
    "creator_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "creator_id"),
    CONSTRAINT "user_favorite_creators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_favorite_creators_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "creators" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "user_favorite_publishers" (
    "user_id" TEXT NOT NULL,
    "publisher_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "publisher_id"),
    CONSTRAINT "user_favorite_publishers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_favorite_publishers_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "user_favorite_series" (
    "user_id" TEXT NOT NULL,
    "series_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "series_id"),
    CONSTRAINT "user_favorite_series_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_favorite_series_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_lists" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" TEXT NOT NULL,
    "system_key" TEXT,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'list-filter',
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_list_items" (
    "list_id" INTEGER NOT NULL,
    "content_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("list_id", "content_id"),
    CONSTRAINT "content_list_items_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "content_lists" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_list_items_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "user_settings" (
    "user_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" DATETIME NOT NULL,

    PRIMARY KEY ("user_id", "key"),
    CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "expires_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_accessed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_agent" TEXT,
    "ip" TEXT,
    CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "scopes" TEXT NOT NULL,
    "expires_at" DATETIME,
    "last_used_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "api_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "image_metas" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "entry_index" INTEGER,
    "p_hash_64" TEXT NOT NULL,
    "p_hash_256" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "image_metas_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_annotations" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "entry_index" INTEGER,
    "score" INTEGER,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_annotations_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_annotation_tags" (
    "annotation_id" INTEGER NOT NULL,
    "tag_id" INTEGER NOT NULL,

    PRIMARY KEY ("annotation_id", "tag_id"),
    CONSTRAINT "content_annotation_tags_annotation_id_fkey" FOREIGN KEY ("annotation_id") REFERENCES "content_annotations" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_annotation_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "view_sessions" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" TEXT NOT NULL,
    "content_id" INTEGER,
    "content_type_id" TEXT NOT NULL,
    "title_snapshot" TEXT,
    "maturity_rating_snapshot" TEXT,
    "root_content_id" INTEGER,
    "file_index" INTEGER NOT NULL DEFAULT 0,
    "started_at" DATETIME NOT NULL,
    "ended_at" DATETIME NOT NULL,
    "active_ms" INTEGER NOT NULL,
    "content_ms" INTEGER,
    "unit_kind" TEXT NOT NULL,
    "unit_b0" INTEGER NOT NULL DEFAULT 0,
    "unit_b1" INTEGER NOT NULL DEFAULT 0,
    "unit_b2" INTEGER NOT NULL DEFAULT 0,
    "unit_b3" INTEGER NOT NULL DEFAULT 0,
    "unit_b4" INTEGER NOT NULL DEFAULT 0,
    "start_pos" INTEGER,
    "end_pos" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "view_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "view_sessions_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_hourly" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hour_start" DATETIME NOT NULL,
    "user_id" TEXT NOT NULL DEFAULT '-',
    "category" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL DEFAULT 0,
    "requests" INTEGER NOT NULL DEFAULT 0
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_content_bookmarks" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "user_id" TEXT NOT NULL,
    "file_index" INTEGER NOT NULL DEFAULT 0,
    "position_start" INTEGER NOT NULL DEFAULT 0,
    "position_end" INTEGER,
    "comment" TEXT,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_bookmarks_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_content_bookmarks" ("comment", "content_id", "created_at", "file_index", "id", "position_end", "position_start", "updated_at") SELECT "comment", "content_id", "created_at", "file_index", "id", "position_end", "position_start", "updated_at" FROM "content_bookmarks";
DROP TABLE "content_bookmarks";
ALTER TABLE "new_content_bookmarks" RENAME TO "content_bookmarks";
CREATE INDEX "content_bookmarks_user_id_content_id_idx" ON "content_bookmarks"("user_id", "content_id");
CREATE INDEX "content_bookmarks_content_id_idx" ON "content_bookmarks"("content_id");
CREATE TABLE "new_content_progress" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "user_id" TEXT NOT NULL,
    "file_index" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_finished" BOOLEAN NOT NULL DEFAULT false,
    "comment" TEXT,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_progress_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_content_progress" ("comment", "content_id", "created_at", "file_index", "id", "is_finished", "position", "updated_at") SELECT "comment", "content_id", "created_at", "file_index", "id", "is_finished", "position", "updated_at" FROM "content_progress";
DROP TABLE "content_progress";
ALTER TABLE "new_content_progress" RENAME TO "content_progress";
CREATE INDEX "content_progress_content_id_idx" ON "content_progress"("content_id");
CREATE UNIQUE INDEX "content_progress_user_id_content_id_file_index_key" ON "content_progress"("user_id", "content_id", "file_index");
CREATE TABLE "new_content_purchases" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publisher_id" INTEGER NOT NULL,
    CONSTRAINT "content_purchases_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_purchases" ("content_id", "publisher_id") SELECT "content_id", "publisher_id" FROM "content_purchases";
DROP TABLE "content_purchases";
ALTER TABLE "new_content_purchases" RENAME TO "content_purchases";
CREATE TABLE "new_content_social_medias" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "author_id" INTEGER NOT NULL,
    CONSTRAINT "content_social_medias_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_social_medias_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_social_medias" ("author_id", "content_id") SELECT "author_id", "content_id" FROM "content_social_medias";
DROP TABLE "content_social_medias";
ALTER TABLE "new_content_social_medias" RENAME TO "content_social_medias";
CREATE TABLE "new_contents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "platform_id" INTEGER,
    "content_type_id" TEXT NOT NULL,
    "maturity_rating_id" TEXT,
    "parent_content_id" INTEGER,
    "thumbnail_path" TEXT,
    "path" TEXT,
    "label" TEXT,
    "external_id" TEXT,
    "url" TEXT,
    "release_date" DATETIME,
    "score" INTEGER DEFAULT 0,
    "vol_number" REAL,
    "series_id" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessed_at" DATETIME,
    "deleted_at" DATETIME,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_parent_content_id_fkey" FOREIGN KEY ("parent_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contents_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_contents" ("accessed_at", "content_type_id", "created_at", "deleted_at", "external_id", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "thumbnail_path", "title", "updated_at", "url") SELECT "accessed_at", "content_type_id", "created_at", "deleted_at", "external_id", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "thumbnail_path", "title", "updated_at", "url" FROM "contents";
DROP TABLE "contents";
ALTER TABLE "new_contents" RENAME TO "contents";
CREATE TABLE "new_subscription_plans" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "author_id" INTEGER NOT NULL,
    "archived_at" DATETIME,
    CONSTRAINT "subscription_plans_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_subscription_plans" ("archived_at", "author_id", "id", "name", "tier") SELECT "archived_at", "author_id", "id", "name", "tier" FROM "subscription_plans";
DROP TABLE "subscription_plans";
ALTER TABLE "new_subscription_plans" RENAME TO "subscription_plans";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "user_favorite_creators_creator_id_idx" ON "user_favorite_creators"("creator_id");

-- CreateIndex
CREATE INDEX "user_favorite_publishers_publisher_id_idx" ON "user_favorite_publishers"("publisher_id");

-- CreateIndex
CREATE INDEX "user_favorite_series_series_id_idx" ON "user_favorite_series"("series_id");

-- CreateIndex
CREATE INDEX "content_lists_user_id_idx" ON "content_lists"("user_id");

-- CreateIndex
CREATE INDEX "content_lists_is_shared_idx" ON "content_lists"("is_shared");

-- CreateIndex
CREATE UNIQUE INDEX "content_lists_user_id_system_key_key" ON "content_lists"("user_id", "system_key");

-- CreateIndex
CREATE INDEX "content_list_items_content_id_idx" ON "content_list_items"("content_id");

-- CreateIndex
CREATE INDEX "content_list_items_list_id_created_at_idx" ON "content_list_items"("list_id", "created_at");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_token_hash_key" ON "api_keys"("token_hash");

-- CreateIndex
CREATE INDEX "api_keys_user_id_idx" ON "api_keys"("user_id");

-- CreateIndex
CREATE INDEX "image_metas_p_hash_64_idx" ON "image_metas"("p_hash_64");

-- CreateIndex
CREATE UNIQUE INDEX "image_metas_content_id_file_index_entry_index_key" ON "image_metas"("content_id", "file_index", "entry_index");

-- CreateIndex
CREATE UNIQUE INDEX "content_annotations_content_id_file_index_entry_index_key" ON "content_annotations"("content_id", "file_index", "entry_index");

-- CreateIndex
CREATE INDEX "view_sessions_user_id_started_at_idx" ON "view_sessions"("user_id", "started_at");

-- CreateIndex
CREATE INDEX "view_sessions_started_at_idx" ON "view_sessions"("started_at");

-- CreateIndex
CREATE INDEX "view_sessions_root_content_id_started_at_idx" ON "view_sessions"("root_content_id", "started_at");

-- CreateIndex
CREATE INDEX "view_sessions_content_id_idx" ON "view_sessions"("content_id");

-- CreateIndex
CREATE INDEX "transfer_hourly_hour_start_idx" ON "transfer_hourly"("hour_start");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_hourly_hour_start_user_id_category_direction_key" ON "transfer_hourly"("hour_start", "user_id", "category", "direction");

