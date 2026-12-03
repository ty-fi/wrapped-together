-- send-invite reads the member's invite code with the service role. Hosted
-- Supabase doesn't grant table privileges by default (the local stack does), so
-- this was missing in production and the function couldn't find any member's code.
grant select on public.invites to service_role;
