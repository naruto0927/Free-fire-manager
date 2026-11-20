-- ============================================================================
-- Admin Bootstrap Template (Run in Supabase SQL Editor after creating your Admin user)
-- ============================================================================
-- Step 1: Go to Supabase Dashboard -> Authentication -> Users -> Add User
--         Create your administrator email + strong password (disable public signups
--         under Authentication -> Providers -> Email -> Disable Sign Ups).
-- Step 2: Copy the newly created user's UUID and email, then run:

-- INSERT INTO public.admin_users (user_id, email)
-- VALUES ('00000000-0000-0000-0000-000000000000', 'admin@example.com')
-- ON CONFLICT (user_id) DO NOTHING;

-- Optional: Verify your admin entry
-- SELECT * FROM public.admin_users;
