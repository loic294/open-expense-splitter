-- Keep the identifier when group settings re-save temporary members.
ALTER TABLE platform_invites ADD COLUMN temporary_member_id TEXT;
