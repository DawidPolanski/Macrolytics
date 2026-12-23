CREATE TABLE IF NOT EXISTS planner_states (
  user_id uuid PRIMARY KEY,
  data jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
