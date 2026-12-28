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
    "kind" TEXT NOT NULL DEFAULT 'position',
    "comment" TEXT,
    "file_path" TEXT,
    "file_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "content_bookmarks_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_bookmarks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_content_bookmarks" ("comment", "content_id", "created_at", "file_index", "file_name", "file_path", "id", "position_end", "position_start", "updated_at", "user_id") SELECT "comment", "content_id", "created_at", "file_index", "file_name", "file_path", "id", "position_end", "position_start", "updated_at", "user_id" FROM "content_bookmarks";
DROP TABLE "content_bookmarks";
ALTER TABLE "new_content_bookmarks" RENAME TO "content_bookmarks";
CREATE INDEX "content_bookmarks_user_id_content_id_idx" ON "content_bookmarks"("user_id", "content_id");
CREATE INDEX "content_bookmarks_content_id_idx" ON "content_bookmarks"("content_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

