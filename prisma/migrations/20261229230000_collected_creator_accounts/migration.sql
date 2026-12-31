-- CreateTable
CREATE TABLE "collected_creator_accounts" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "profile_id" INTEGER NOT NULL,
    "platform_name" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "basis" TEXT NOT NULL,
    CONSTRAINT "collected_creator_accounts_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "collected_creator_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "collected_creator_accounts_profile_id_platform_name_external_id_key" ON "collected_creator_accounts"("profile_id", "platform_name", "external_id");

