ALTER TABLE run_tickets
ADD COLUMN client_ip TEXT NOT NULL DEFAULT 'unknown';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_run_tickets_ip_issued
ON run_tickets(client_ip, issued_at);
--> statement-breakpoint
PRAGMA optimize;
