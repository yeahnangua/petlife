CREATE INDEX IF NOT EXISTS idx_user_coupons_owner_campaign ON user_coupons(user_id, campaign_id);
