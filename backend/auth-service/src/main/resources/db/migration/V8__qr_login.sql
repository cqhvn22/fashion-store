CREATE TABLE qr_login_challenges (
    claim_hash CHAR(64) PRIMARY KEY,
    approval_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '2 minutes'),
    approved_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    approved_session_version BIGINT
);

CREATE INDEX ix_qr_login_challenges_expiry ON qr_login_challenges(expires_at);
