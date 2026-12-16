import os

def required(name):
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing environment variable: {name}")
    return value

API_ID = int(required("API_ID"))
API_HASH = required("API_HASH")
BOT_TOKEN = required("BOT_TOKEN")
CHANNEL_ID = int(required("TELEGRAM_CHANNEL_ID"))
SUPABASE_URL = required("SUPABASE_URL").rstrip("/")
SUPABASE_KEY = required("SUPABASE_SERVICE_ROLE_KEY")
PORT = int(os.getenv("PORT", "8000"))
