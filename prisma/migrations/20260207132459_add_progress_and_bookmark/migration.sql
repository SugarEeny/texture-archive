-- CreateTable
CREATE TABLE "content_progress" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "content_variant_id" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,
    "comment" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_progress_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_progress_content_variant_id_fkey" FOREIGN KEY ("content_variant_id") REFERENCES "content_variants" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_bookmarks" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "content_variant_id" INTEGER,
    "position_start" INTEGER NOT NULL DEFAULT 0,
    "position_end" INTEGER,
    "comment" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_bookmarks_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_bookmarks_content_variant_id_fkey" FOREIGN KEY ("content_variant_id") REFERENCES "content_variants" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
