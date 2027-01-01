ALTER TABLE "expenses" ADD COLUMN receipt_type VARCHAR(12) CHECK (receipt_type IN ('INVOICE','TICKET','NONE'));
ALTER TABLE "general_expenses" ADD COLUMN receipt_type VARCHAR(12) CHECK (receipt_type IN ('INVOICE','TICKET','NONE'));
