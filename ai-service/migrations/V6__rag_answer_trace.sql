ALTER TABLE chat_messages ADD COLUMN answer_meta JSONB;

ALTER TABLE chat_message_sources
    ADD COLUMN citation TEXT,
    ADD COLUMN source_ref TEXT;

CREATE TABLE rag_sync_status (
    source TEXT PRIMARY KEY,
    last_success TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    counts JSONB,
    error TEXT
);
