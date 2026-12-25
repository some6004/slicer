create index if not exists tenant_quote_rate_limits_ip_action_idx on public.tenant_quote_rate_limits(ip_hash,action,created_at desc);

-- Tenant signup rate limit: 5 successfully created accounts per IP hash per hour.
-- Tenant admin login rate limit: 10 failed credentials per IP hash per 15 minutes.
-- Quote submission rate limit: 20 accepted quotes per tenant/IP hash per hour.
