-- Better Auth 1.7 uses these fields for enrollment state and account lockout.
ALTER TABLE "twoFactor"
  ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "failedVerificationCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lockedUntil" TIMESTAMP(3);

-- Keep existing enabled factors verified, but do not bless pending enrollments.
UPDATE "twoFactor" AS factor
SET "verified" = false
FROM "user" AS account
WHERE factor."userId" = account."id"
  AND account."twoFactorEnabled" = false;
