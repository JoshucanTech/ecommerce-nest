ALTER TABLE "users"
ADD COLUMN "avatarPublicId" TEXT;

ALTER TABLE "vendors"
ADD COLUMN "businessLogoPublicId" TEXT,
ADD COLUMN "coverImagePublicId" TEXT;
