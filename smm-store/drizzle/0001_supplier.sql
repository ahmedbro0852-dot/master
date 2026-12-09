CREATE TABLE supplier_config (
 id INTEGER PRIMARY KEY CHECK (id = 1),
 encrypted_key TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE supplier_services (
 id INTEGER PRIMARY KEY,
 platform TEXT NOT NULL,
 label TEXT NOT NULL,
 price_units INTEGER NOT NULL,
 minimum INTEGER NOT NULL,
 maximum INTEGER NOT NULL,
 active INTEGER NOT NULL DEFAULT 1
);
