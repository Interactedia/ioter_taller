CREATE TABLE cost_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 category_id uuid REFERENCES expense_categories(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 worker_id uuid REFERENCES workers(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 expense_id uuid REFERENCES expenses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 general_id uuid REFERENCES general_expenses(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 payroll_id uuid REFERENCES payroll(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 period varchar(7) NOT NULL, revision integer NOT NULL CHECK(revision>0),
 kind varchar(12) NOT NULL CHECK(kind IN ('FIXED','VARIABLE','MIXED','EXCEPTIONAL')),
 fixed decimal(14,2), reason varchar(500) NOT NULL, evidence varchar(200) NOT NULL,
 created_at timestamptz(6) NOT NULL DEFAULT now(),
 CHECK(num_nonnulls(category_id,worker_id,expense_id,general_id,payroll_id)=1),
 CHECK((kind='MIXED' AND fixed IS NOT NULL AND fixed>=0) OR (kind<>'MIXED' AND fixed IS NULL)),
 UNIQUE NULLS NOT DISTINCT(category_id,worker_id,expense_id,general_id,payroll_id,period,revision)
);
