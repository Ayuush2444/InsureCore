CREATE TABLE roles (name text PRIMARY KEY);
INSERT INTO roles VALUES ('policyholder'),('agent'),('underwriter'),('claims'),('finance'),('admin');

CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE,
 name text NOT NULL, password_hash text NOT NULL, role text NOT NULL REFERENCES roles,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
 refresh_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE reset_tokens (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users, expires_at timestamptz NOT NULL
);
CREATE TABLE customers (
 id uuid PRIMARY KEY REFERENCES users, agent_id uuid REFERENCES users, region text NOT NULL DEFAULT 'Central'
);
CREATE TABLE products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE,
 description text NOT NULL, active boolean NOT NULL DEFAULT true
);
CREATE TABLE product_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), product_id uuid NOT NULL REFERENCES products,
 version integer NOT NULL CHECK(version > 0), rule_version text NOT NULL,
 base numeric(14,2) NOT NULL CHECK(base >= 0),
 coverage_limit numeric(14,2) NOT NULL CHECK(coverage_limit > 0),
 deductible numeric(14,2) NOT NULL CHECK(deductible BETWEEN 0 AND coverage_limit),
 exclusions text[] NOT NULL DEFAULT '{}', UNIQUE(product_id,version)
);
CREATE TABLE quotes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid NOT NULL REFERENCES customers,
 product_version_id uuid NOT NULL REFERENCES product_versions, created_by uuid NOT NULL REFERENCES users,
 premium numeric(14,2) NOT NULL CHECK(premium >= 0), breakdown jsonb NOT NULL,
 risk text NOT NULL CHECK(risk IN ('standard','elevated')),
 status text NOT NULL CHECK(status IN ('READY','PENDING','APPROVED','REJECTED','ISSUED')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE underwriting_decisions (
 quote_id uuid PRIMARY KEY REFERENCES quotes, actor_id uuid NOT NULL REFERENCES users,
 approved boolean NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), quote_id uuid NOT NULL UNIQUE REFERENCES quotes,
 customer_id uuid NOT NULL REFERENCES customers, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE policy_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy_id uuid NOT NULL REFERENCES policies,
 starts date NOT NULL, expires date NOT NULL CHECK(expires >= starts), insured_name text NOT NULL,
 UNIQUE(policy_id,starts)
);
CREATE TABLE endorsements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy_version_id uuid NOT NULL REFERENCES policy_versions,
 requested_name text NOT NULL, status text NOT NULL DEFAULT 'REQUESTED'
 CHECK(status IN ('REQUESTED','APPLIED')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE claims (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy_version_id uuid NOT NULL REFERENCES policy_versions,
 customer_id uuid NOT NULL REFERENCES customers, officer_id uuid REFERENCES users,
 incident date NOT NULL, category text NOT NULL, description text NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount > 0), eligible_payout numeric(14,2) NOT NULL CHECK(eligible_payout >= 0),
 status text NOT NULL CHECK(status IN ('SUBMITTED','UNDER_REVIEW','EVIDENCE_REQUIRED','ASSESSMENT_PENDING',
 'APPROVED','REJECTED','APPEAL_SUBMITTED','APPEAL_UNDER_REVIEW','APPEAL_APPROVED','APPEAL_REJECTED','SETTLEMENT_PENDING','SETTLED','CLOSED')),
 created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
 UNIQUE(policy_version_id,incident,category)
);
CREATE TABLE claim_evidence (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), claim_id uuid NOT NULL REFERENCES claims,
 filename text NOT NULL, media_type text NOT NULL, digest text NOT NULL, content bytea NOT NULL,
 verified_by uuid REFERENCES users, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(claim_id,digest), CHECK(octet_length(content) BETWEEN 1 AND 5242880)
);
CREATE TABLE claim_assessments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), claim_id uuid NOT NULL REFERENCES claims,
 actor_id uuid NOT NULL REFERENCES users, notes text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE claim_decisions (
 claim_id uuid NOT NULL REFERENCES claims, stage text NOT NULL CHECK(stage IN ('INITIAL','APPEAL')),
 actor_id uuid NOT NULL REFERENCES users, approved boolean NOT NULL, reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(claim_id,stage)
);
CREATE TABLE claim_appeals (
 claim_id uuid PRIMARY KEY REFERENCES claims, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE settlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), claim_id uuid NOT NULL UNIQUE REFERENCES claims,
 amount numeric(14,2) NOT NULL CHECK(amount > 0), paid_at timestamptz
);
CREATE TABLE payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), policy_version_id uuid UNIQUE REFERENCES policy_versions,
 settlement_id uuid UNIQUE REFERENCES settlements, amount numeric(14,2) NOT NULL CHECK(amount >= 0),
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(num_nonnulls(policy_version_id,settlement_id)=1)
);
CREATE TABLE integration_events (
 id text PRIMARY KEY, provider text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users,
 message text NOT NULL, delivered_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE background_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), notification_id uuid NOT NULL UNIQUE REFERENCES notifications,
 attempts integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'QUEUED'
 CHECK(status IN ('QUEUED','DELIVERED','FAILED')), available_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid REFERENCES users,
 action text NOT NULL, resource_id text, request_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE incident_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL REFERENCES users,
 summary text NOT NULL, findings text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE idempotency_keys (
 actor_id uuid NOT NULL REFERENCES users, key text NOT NULL, fingerprint text NOT NULL,
 response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor_id,key)
);
CREATE INDEX quotes_customer_idx ON quotes(customer_id,created_at DESC);
CREATE INDEX claims_customer_idx ON claims(customer_id,created_at DESC);
CREATE INDEX claims_officer_idx ON claims(officer_id,status);
CREATE INDEX policies_customer_idx ON policies(customer_id,created_at DESC);
CREATE INDEX jobs_queue_idx ON background_jobs(available_at) WHERE status='QUEUED';

CREATE FUNCTION protect_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit history is append-only'; END;
$$;
CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_logs
FOR EACH STATEMENT EXECUTE FUNCTION protect_audit();
