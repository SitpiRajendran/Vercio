CREATE TABLE "orphan_backups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_slug" text NOT NULL,
	"project_name" text NOT NULL,
	"environment_slug" text NOT NULL,
	"environment_name" text NOT NULL,
	"destination_id" uuid,
	"location" text NOT NULL,
	"encrypted" boolean NOT NULL,
	"items" jsonb NOT NULL,
	"size_bytes" bigint NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "compose_source" text;--> statement-breakpoint
ALTER TABLE "deployments" ADD COLUMN "reuse_variables" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "env_variables" ADD COLUMN "linked_to" text;--> statement-breakpoint
ALTER TABLE "orphan_backups" ADD CONSTRAINT "orphan_backups_destination_id_backup_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."backup_destinations"("id") ON DELETE set null ON UPDATE no action;