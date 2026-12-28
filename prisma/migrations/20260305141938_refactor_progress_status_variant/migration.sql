/*
  Warnings:

  - You are about to drop the `content_variants` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `statuses` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the column `content_variant_id` on the `content_bookmarks` table. All the data in the column will be lost.
  - You are about to drop the column `content_variant_id` on the `content_progress` table. All the data in the column will be lost.
  - You are about to drop the column `main_content_type_id` on the `contents` table. All the data in the column will be lost.
  - You are about to drop the column `status_id` on the `contents` table. All the data in the column will be lost.
  - You are about to drop the column `thumbnail` on the `contents` table. All the data in the column will be lost.
  - You are about to drop the column `parent_id` on the `tags` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "statuses_name_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "content_variants";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "statuses";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "tag_categories" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "tag_relations" (
    "parent_id" INTEGER NOT NULL,
    "child_id" INTEGER NOT NULL,

    PRIMARY KEY ("parent_id", "child_id"),
    CONSTRAINT "tag_relations_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tag_relations_child_id_fkey" FOREIGN KEY ("child_id") REFERENCES "tags" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "content_files" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL,
    "file_name" TEXT,
    "length" INTEGER,
    CONSTRAINT "content_files_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_content_bookmarks" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL DEFAULT 0,
    "position_start" INTEGER NOT NULL DEFAULT 0,
    "position_end" INTEGER,
    "comment" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_bookmarks_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_content_bookmarks" ("comment", "content_id", "created_at", "id", "position_end", "position_start", "updated_at") SELECT "comment", "content_id", "created_at", "id", "position_end", "position_start", "updated_at" FROM "content_bookmarks";
DROP TABLE "content_bookmarks";
ALTER TABLE "new_content_bookmarks" RENAME TO "content_bookmarks";
CREATE TABLE "new_content_progress" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content_id" INTEGER NOT NULL,
    "file_index" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_finished" BOOLEAN NOT NULL DEFAULT false,
    "comment" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_progress_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_content_progress" ("comment", "content_id", "created_at", "id", "position", "updated_at") SELECT "comment", "content_id", "created_at", "id", "position", "updated_at" FROM "content_progress";
DROP TABLE "content_progress";
ALTER TABLE "new_content_progress" RENAME TO "content_progress";
CREATE UNIQUE INDEX "content_progress_content_id_file_index_key" ON "content_progress"("content_id", "file_index");
CREATE TABLE "new_contents" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "external_id" TEXT,
    "title" TEXT NOT NULL,
    "platform_id" INTEGER,
    "content_type_id" TEXT,
    "maturity_rating_id" TEXT,
    "parent_content_id" INTEGER,
    "variant_type" TEXT,
    "thumbnail_path" TEXT,
    "path" TEXT,
    "label" TEXT,
    "url" TEXT,
    "release_date" DATETIME,
    "score" INTEGER DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accessed_at" DATETIME,
    CONSTRAINT "contents_platform_id_fkey" FOREIGN KEY ("platform_id") REFERENCES "platforms" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_content_type_id_fkey" FOREIGN KEY ("content_type_id") REFERENCES "content_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_maturity_rating_id_fkey" FOREIGN KEY ("maturity_rating_id") REFERENCES "maturity_ratings" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "contents_parent_content_id_fkey" FOREIGN KEY ("parent_content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_contents" ("accessed_at", "created_at", "external_id", "id", "label", "maturity_rating_id", "path", "platform_id", "release_date", "score", "title", "updated_at", "url") SELECT "accessed_at", "created_at", "external_id", "id", "label", "maturity_rating_id", "path", "platform_id", "release_date", "score", "title", "updated_at", "url" FROM "contents";
DROP TABLE "contents";
ALTER TABLE "new_contents" RENAME TO "contents";
CREATE TABLE "new_tags" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "title" TEXT NOT NULL,
    "category_id" INTEGER,
    CONSTRAINT "tags_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "tag_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_tags" ("id", "title") SELECT "id", "title" FROM "tags";
DROP TABLE "tags";
ALTER TABLE "new_tags" RENAME TO "tags";
CREATE UNIQUE INDEX "tags_title_key" ON "tags"("title");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "tag_categories_name_key" ON "tag_categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "content_files_content_id_file_index_key" ON "content_files"("content_id", "file_index");
