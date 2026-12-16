# Dedicated bot deployment branch

Use branch `telegram-bot` in Koyeb, repository root build context, Dockerfile `Dockerfile`, port 8000 and `/health`.

Website deployment remains on `main`. Keep database RPC contracts synchronized between branches. Configure all secrets through Koyeb; do not commit credentials.
