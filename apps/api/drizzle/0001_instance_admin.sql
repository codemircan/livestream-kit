CREATE TABLE "instance_admin" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "instance_admin_singleton" CHECK ("instance_admin"."singleton" = true)
);
--> statement-breakpoint
ALTER TABLE "instance_admin" ADD CONSTRAINT "instance_admin_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;