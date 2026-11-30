CREATE TABLE email_outbox (
 id uniqueidentifier NOT NULL PRIMARY KEY,
 dedupe_key varchar(200) NOT NULL UNIQUE,
 recipient nvarchar(254) NOT NULL,
 template varchar(40) NOT NULL,
 payload nvarchar(max) NOT NULL CHECK (ISJSON(payload)=1),
 state varchar(16) NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','SENDING','SENT','FAILED','SKIPPED')),
 attempts int NOT NULL DEFAULT 0,
 available_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
 lease_id uniqueidentifier NULL,
 created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
 sent_at datetime2 NULL,
 last_error varchar(80) NULL
);
CREATE INDEX IX_email_outbox_dispatch ON email_outbox(state,available_at,created_at);
CREATE TABLE password_resets (
 id uniqueidentifier NOT NULL PRIMARY KEY,
 principal varchar(16) NOT NULL CHECK (principal IN ('customer','admin')),
 account_id uniqueidentifier NOT NULL,
 credential_version int NOT NULL,
 token_hash char(64) NOT NULL UNIQUE,
 created_at datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
 expires_at datetime2 NOT NULL DEFAULT DATEADD(minute,30,SYSUTCDATETIME()),
 consumed_at datetime2 NULL
);
CREATE INDEX IX_password_resets_account ON password_resets(principal,account_id,created_at);
