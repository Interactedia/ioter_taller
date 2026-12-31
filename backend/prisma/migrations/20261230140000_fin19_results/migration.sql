CREATE TABLE delivery_reviews (
 event_id uuid PRIMARY KEY REFERENCES project_status_events(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 decision varchar(12) NOT NULL CHECK (decision IN ('REWORK','INVALIDATE')),
 reason varchar(500) NOT NULL CHECK (length(trim(reason))>0),
 reference varchar(200) NOT NULL CHECK (length(trim(reference))>0),
 created_at timestamptz(6) NOT NULL DEFAULT now()
);
