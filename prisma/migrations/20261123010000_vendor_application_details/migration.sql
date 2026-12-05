ALTER TABLE "vendor_applications"
ADD COLUMN "businessType" TEXT NOT NULL DEFAULT 'other',
ADD COLUMN "requestedCategoryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "users" AS u
SET "vendorApplicationId" = va."id"
FROM "vendor_applications" AS va
WHERE u."id" = va."userId"
  AND u."vendorApplicationId" IS NULL;

CREATE INDEX "vendor_applications_status_createdAt_idx"
ON "vendor_applications"("status", "createdAt");
