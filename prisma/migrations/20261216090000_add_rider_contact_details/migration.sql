ALTER TABLE "rider_applications"
ADD COLUMN "dateOfBirth" TIMESTAMP(3),
ADD COLUMN "residentialAddress" TEXT,
ADD COLUMN "contactPhone" TEXT,
ADD COLUMN "emergencyContactName" TEXT,
ADD COLUMN "emergencyContactRelationship" TEXT,
ADD COLUMN "emergencyContactPhone" TEXT;
