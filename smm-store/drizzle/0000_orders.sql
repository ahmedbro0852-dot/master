CREATE TABLE orders (
 id TEXT PRIMARY KEY,
 customer TEXT NOT NULL,
 service_id INTEGER NOT NULL,
 quantity INTEGER NOT NULL,
 target TEXT NOT NULL,
 price_units INTEGER NOT NULL,
 state TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL,
 due_at TEXT
);
