-- Proof of consent to the privacy policy (Loi n°1/03 du 10 mars 2026).
ALTER TABLE "users" ADD COLUMN "privacyPolicyAcceptedAt" TIMESTAMPTZ(3),
  ADD COLUMN "privacyPolicyVersion" VARCHAR(20);
