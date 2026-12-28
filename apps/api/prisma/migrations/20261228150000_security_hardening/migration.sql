-- Login lockout counts recent auth.login_failed rows (docs/01 §8).
CREATE INDEX "audit_logs_action_createdAt_idx" ON "audit_logs"("action", "createdAt");

-- Access tokens issued before this instant are refused (docs/01 §8).
ALTER TABLE "users" ADD COLUMN "sessionsRevokedAt" TIMESTAMPTZ(3);
