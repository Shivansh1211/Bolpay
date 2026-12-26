ALTER TABLE otp_sessions ADD COLUMN challenge_id varchar(64);
ALTER TABLE otp_sessions ADD COLUMN attempts integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX uq_otp_challenge ON otp_sessions(challenge_id) WHERE challenge_id IS NOT NULL;
