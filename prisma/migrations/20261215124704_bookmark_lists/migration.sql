-- CreateTable
CREATE TABLE "bookmark_lists" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'bookmark',
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "bookmark_lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bookmark_list_items" (
    "list_id" INTEGER NOT NULL,
    "bookmark_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "excerpt" TEXT,
    "chapter_title" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("list_id", "bookmark_id"),
    CONSTRAINT "bookmark_list_items_list_id_fkey" FOREIGN KEY ("list_id") REFERENCES "bookmark_lists" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "bookmark_list_items_bookmark_id_fkey" FOREIGN KEY ("bookmark_id") REFERENCES "content_bookmarks" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "bookmark_lists_user_id_sort_order_idx" ON "bookmark_lists"("user_id", "sort_order");

-- CreateIndex
CREATE INDEX "bookmark_lists_is_shared_idx" ON "bookmark_lists"("is_shared");

-- CreateIndex
CREATE INDEX "bookmark_list_items_list_id_position_idx" ON "bookmark_list_items"("list_id", "position");

-- CreateIndex
CREATE INDEX "bookmark_list_items_bookmark_id_idx" ON "bookmark_list_items"("bookmark_id");

