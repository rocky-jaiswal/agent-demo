-- Orders the support agent can look up (and refund)
CREATE TABLE orders (
  id             uuid PRIMARY KEY,
  customer_email text NOT NULL,
  status         text NOT NULL,
  total_cents    int  NOT NULL,
  tracking_code  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO orders (id, customer_email, status, total_cents, tracking_code) VALUES
  ('0f8fad5b-d9cb-469f-a165-70867728950e', 'jane@example.com',  'shipped',    6297,  'TRK-4F2A9C11'),
  ('7c9e6679-7425-40de-944b-e07fc1f90ae7', 'bob@example.com',   'processing', 20397, NULL),
  ('9b2d3f4e-1c2a-4b8d-9e7f-6a5b4c3d2e1f', 'ana@example.com',   'delivered',  2499,  'TRK-1B7D3E42'),
  ('3fa85f64-5717-4562-b3fc-2c963f66afa6', 'li@example.com',    'delivered',  34900, 'TRK-9C0E5A77');

-- The state machine, persisted: state + history + data. Re-running the workflow on a row resumes it.
CREATE TABLE tickets (
  id               uuid PRIMARY KEY,
  state            text  NOT NULL,
  data             jsonb NOT NULL,
  history          jsonb NOT NULL DEFAULT '[]',
  trace_ids        text[] NOT NULL DEFAULT '{}', -- one per episode: "what happened to this ticket?"
  last_traceparent text,                         -- the next episode links to this one
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tickets_state ON tickets (state);

-- Stand-in for an email provider
CREATE TABLE sent_emails (
  id         bigserial PRIMARY KEY,
  ticket_id  uuid NOT NULL REFERENCES tickets (id),
  to_address text NOT NULL,
  subject    text NOT NULL,
  body       text NOT NULL,
  sent_at    timestamptz NOT NULL DEFAULT now()
);
