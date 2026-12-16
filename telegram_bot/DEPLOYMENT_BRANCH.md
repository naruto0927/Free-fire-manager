# Dedicated bot deployment branch

Use branch `telegram-bot` in Koyeb, repository root build context, Dockerfile `telegram_bot/Dockerfile`, port 8000 and `/health`.

Website deployment remains on `main`. Keep database RPC contracts synchronized between branches. Configure all secrets through Koyeb; do not commit credentials.
