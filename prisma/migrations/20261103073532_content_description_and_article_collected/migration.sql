-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_contents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "title_key" TEXT,
    "platform_id" INTEGER,
    "content_type_id" TEXT NOT NULL,
    "maturity_rating_id" TEXT,
    "parent_content_id" INTEGER,
    "thumbnail_path" TEXT,
    "path" TEXT,
    "label" TEXT,
    "description" TEXT,
    "external_id" TEXT,
    "url" TEXT,
    "release_date" DATETIME,
    "released_at" DATETIME,
    "score" INTEGER DEFAULT 0,
    "vol_number" REAL,
    "series_id" INTEGER,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessed_at" DATETIME,
    "deleted_at" DATETIME,
    "file_source_content_id" INTEGER,
    "fingerprint_version" INTEGER,
    "fingerprinted_at" DATETIME,
    "diff_group_version" INTEGER,
    "diff_grouped_at" DATETIME,
    "diff_groups_edited_at" DATETIME,
    "reading_direction" TEXT,
    "comic_info_written_hash" TEXT,
    "comic_info_written_at" DATETIME,
    "article_collected_id" INTEGER,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_parent_content_id_fkey" FOREIGN KEY ("parent_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contents_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_file_source_content_id_fkey" FOREIGN KEY ("file_source_content_id") REFERENCES "contents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_article_collected_id_fkey" FOREIGN KEY ("article_collected_id") REFERENCES "collected_metadata" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_contents" ("accessed_at", "comic_info_written_at", "comic_info_written_hash", "content_type_id", "created_at", "deleted_at", "diff_group_version", "diff_grouped_at", "diff_groups_edited_at", "external_id", "file_source_content_id", "fingerprint_version", "fingerprinted_at", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "reading_direction", "release_date", "released_at", "score", "series_id", "thumbnail_path", "title", "title_key", "updated_at", "url", "vol_number") SELECT "accessed_at", "comic_info_written_at", "comic_info_written_hash", "content_type_id", "created_at", "deleted_at", "diff_group_version", "diff_grouped_at", "diff_groups_edited_at", "external_id", "file_source_content_id", "fingerprint_version", "fingerprinted_at", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "reading_direction", "release_date", "released_at", "score", "series_id", "thumbnail_path", "title", "title_key", "updated_at", "url", "vol_number" FROM "contents";
DROP TABLE "contents";
ALTER TABLE "new_contents" RENAME TO "contents";
CREATE INDEX "contents_file_source_content_id_idx" ON "contents"("file_source_content_id");
CREATE INDEX "contents_article_collected_id_idx" ON "contents"("article_collected_id");
CREATE UNIQUE INDEX "contents_platform_id_external_id_key" ON "contents"("platform_id", "external_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

