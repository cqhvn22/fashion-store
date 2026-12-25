CREATE TABLE chat_model_settings (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    provider text NOT NULL CHECK (provider IN ('openrouter','gemini')),
    model text NOT NULL,
    allow_fallback boolean NOT NULL DEFAULT false
);

ALTER TABLE conversations ADD COLUMN active_request_id uuid;
