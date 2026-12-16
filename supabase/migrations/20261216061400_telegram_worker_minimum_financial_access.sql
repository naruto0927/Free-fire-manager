-- Allow the service-role worker to read tournament data and acknowledge Telegram IDs.
GRANT SELECT ON public.earnings, public.earning_allocations TO service_role;
GRANT UPDATE (telegram_channel_id, telegram_message_id) ON public.earnings TO service_role;
