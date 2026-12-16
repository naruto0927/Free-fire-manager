# Telegram worker deployment (Koyeb)

Deploy only after applying and testing migrations 004–008 in order.

## Koyeb
- Create a Web Service connected to this GitHub repository.
- Choose the approved branch (development only for testing).
- Select Dockerfile build, with repository root as build context and `telegram_bot/Dockerfile` as Dockerfile path.
- Configure one instance, HTTP port 8000, health check GET /health.
- Choose free instance if available for your account and region.
- Set environment secrets from telegram_bot/.env.example. Never use a VITE_ prefix for backend secrets.
- Add the bot to the private destination channel as administrator with post, edit and delete permissions.
- Use an integer channel ID (typically -100...).
- Set SUPABASE_URL to the project URL and SUPABASE_SERVICE_ROLE_KEY to the legacy server-only service-role JWT. This key has broad database access; restrict access to the hosting account and rotate on exposure.
- Configure UptimeRobot HTTP monitoring against the deployed HTTPS /health URL, subject to hosting terms. Monitoring is not a guarantee against suspension or restarts.

## Local smoke test
From the repository root:
```sh
docker build -f telegram_bot/Dockerfile -t ff-tournament-worker .
docker run --rm --env-file telegram_bot/.env -p 8000:8000 ff-tournament-worker
```

Use a test database and test channel, not production, for smoke tests.

## Delivery semantics
The outbox provides at-least-once processing, not exactly-once delivery. Migration 008 persists an uncertain-send marker before each new post. If acknowledgement is lost, the worker refuses to send another copy until an administrator reconciles it. Inspect the private channel for the tournament ID in the caption, then call reconcile_telegram_send with the earning UUID and both actual Telegram IDs, or null for both only after confirming no post exists. This is manual recovery, not exactly-once delivery. Do not run multiple worker instances during initial deployment.

Health responds 503 until Telegram startup and a successful queue poll. No credentials or financial data are exposed in health responses.

## Evidence
Uploads are private and capped at 10 MB per image. Very large pixel dimensions can be rejected by the worker. Replaced or failed uploads can leave unreferenced objects; cleanup is not yet automated.
