-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_content_purchases" (
    "content_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "publisher_id" INTEGER,
    "author_id" INTEGER,
    CONSTRAINT "content_purchases_content_id_fkey" FOREIGN KEY ("content_id") REFERENCES "contents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_publisher_id_fkey" FOREIGN KEY ("publisher_id") REFERENCES "publishers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "content_purchases_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "creators" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_content_purchases" ("content_id", "publisher_id") SELECT "content_id", "publisher_id" FROM "content_purchases";
DROP TABLE "content_purchases";
ALTER TABLE "new_content_purchases" RENAME TO "content_purchases";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

