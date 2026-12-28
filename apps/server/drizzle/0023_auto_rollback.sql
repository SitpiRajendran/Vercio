ALTER TABLE "deployments" ADD COLUMN "crashed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "environments" ADD COLUMN "auto_rollback" jsonb DEFAULT '{}'::jsonb NOT NULL;