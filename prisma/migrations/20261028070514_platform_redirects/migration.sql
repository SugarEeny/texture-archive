-- CreateTable
CREATE TABLE "platform_redirects" (
    "from_platform_id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "from_name" TEXT NOT NULL,
    "to_platform_id" INTEGER NOT NULL,
    CONSTRAINT "platform_redirects_to_platform_id_fkey" FOREIGN KEY ("to_platform_id") REFERENCES "platforms" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "platform_redirects_to_platform_id_idx" ON "platform_redirects"("to_platform_id");

