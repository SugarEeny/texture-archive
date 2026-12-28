-- CreateTable
CREATE TABLE "content_fingerprints" (
    "content_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "pos_ms" INTEGER,
    "file_index" INTEGER,
    "entry_index" INTEGER,

    PRIMARY KEY ("content_id", "kind", "ordinal"),
    CONSTRAINT "content_fingerprints_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audio_fingerprints" (
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "frame_count" INTEGER NOT NULL,
    "fingerprint" BLOB NOT NULL,

    PRIMARY KEY ("content_id", "file_index"),
    CONSTRAINT "audio_fingerprints_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "duplicate_dismissals" (
    "content_id_a" INTEGER NOT NULL,
    "content_id_b" INTEGER NOT NULL,
    "dismissed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("content_id_a", "content_id_b"),
    CONSTRAINT "duplicate_dismissals_content_id_a_fkey" FOREIGN KEY ("content_id_a") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "duplicate_dismissals_content_id_b_fkey" FOREIGN KEY ("content_id_b") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "file_source_content_id" INTEGER,
    "fingerprint_version" INTEGER,
    "fingerprinted_at" DATETIME,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "contents_parent_content_id_fkey" FOREIGN KEY ("parent_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "contents_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_file_source_content_id_fkey" FOREIGN KEY ("file_source_content_id") REFERENCES "contents" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_contents" ("accessed_at", "content_type_id", "created_at", "deleted_at", "external_id", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "series_id", "thumbnail_path", "title", "updated_at", "url", "vol_number") SELECT "accessed_at", "content_type_id", "created_at", "deleted_at", "external_id", "id", "label", "maturity_rating_id", "parent_content_id", "path", "platform_id", "release_date", "score", "series_id", "thumbnail_path", "title", "updated_at", "url", "vol_number" FROM "contents";
DROP TABLE "contents";
ALTER TABLE "new_contents" RENAME TO "contents";
CREATE INDEX "contents_file_source_content_id_idx" ON "contents"("file_source_content_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "content_fingerprints_kind_hash_idx" ON "content_fingerprints"("kind", "hash");

-- CreateIndex
CREATE INDEX "duplicate_dismissals_content_id_b_idx" ON "duplicate_dismissals"("content_id_b");

