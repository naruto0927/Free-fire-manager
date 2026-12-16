"""Private owner-only administration; no secrets are returned to Telegram."""
import asyncio
import time
from uuid import UUID
from pyrogram import filters
from pyrogram.enums import ChatType, ParseMode
from pyrogram.handlers import MessageHandler, CallbackQueryHandler
from pyrogram.types import InlineKeyboardMarkup, InlineKeyboardButton, BotCommand, BotCommandScopeChat
from config import OWNER_ID, CHANNEL_ID

COMMANDS = [
    ("start", "Open owner control panel"),
    ("status", "Check worker health"),
    ("stats", "View publishing statistics"),
    ("queue", "View pending jobs"),
    ("failed", "View failed or uncertain jobs"),
    ("retry", "Retry a pending tournament"),
    ("sync", "Resynchronize a tournament"),
    ("reconcile", "Recover a Telegram message association"),
    ("pause", "Pause automatic publishing"),
    ("resume", "Resume automatic publishing"),
    ("setcommands", "Refresh the command menu"),
    ("help", "Show command usage"),
]

async def set_owner_commands(client):
    return await client.set_bot_commands(
        [BotCommand(command, description) for command, description in COMMANDS],
        scope=BotCommandScopeChat(chat_id=OWNER_ID),
    )

HELP = """Owner commands
/start — control panel
/status — worker health
/stats — publishing statistics
/queue — pending jobs
/failed — failed or uncertain jobs
/retry <tournament UUID> — retry a pending job
/sync <tournament UUID> — requeue a known tournament
/reconcile <UUID> <message ID|none> — recover an uncertain send
/pause — pause publishing
/resume — resume publishing
/setcommands — refresh Telegram command menu
/help — commands

Use reconcile ... none ONLY after checking the channel and confirming no new post exists.
Pause is local to this process and resets on restart."""

def authorized(message, user_id):
    return bool(message and getattr(message, "chat", None)
                and message.chat.type == ChatType.PRIVATE
                and user_id == OWNER_ID)

def menu():
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("Status", callback_data="owner:status"),
         InlineKeyboardButton("Statistics", callback_data="owner:stats")],
        [InlineKeyboardButton("Queue", callback_data="owner:queue"),
         InlineKeyboardButton("Failed", callback_data="owner:failed")],
        [InlineKeyboardButton("Pause", callback_data="owner:pause"),
         InlineKeyboardButton("Resume", callback_data="owner:resume")],
        [InlineKeyboardButton("Help", callback_data="owner:help")],
    ])

def job_summary(rows, failed_only=False):
    pending = [r for r in rows if r["revision"] > r["delivered_revision"]]
    if failed_only:
        pending = [r for r in pending if r.get("last_error") or r.get("send_uncertain")]
    lines = []
    for row in pending[:15]:
        state = "UNCERTAIN — reconcile" if row.get("send_uncertain") else ("FAILED" if row.get("last_error") else "PENDING")
        lines.append(f"{row['earning_id']} | {state} | attempts {row['attempts']}")
    return f"{len(pending)} matching jobs\n" + ("\n".join(lines) or "No matching jobs.")

def register_owner(client, db, state, lock):
    async def action(name, args):
        if name == "setcommands":
            return "Command menu updated." if await set_owner_commands(client) else "Command menu update failed."
        if name in ("start", "help"):
            return HELP
        if name == "status":
            age = time.monotonic() - state["heartbeat"]
            healthy = state["ready"] and age < 180
            return f"Worker: {'healthy' if healthy else 'unavailable'}\nPublishing: {'paused' if state['paused'] else 'running'}\nLast successful database poll: {int(age)}s ago" if state["heartbeat"] else "Worker starting."
        if name in ("stats", "queue", "failed"):
            rows, truncated = await db.jobs()
            suffix = "\nScan capped at 5,000 jobs." if truncated else ""
            if name == "stats":
                pending = [r for r in rows if r["revision"] > r["delivered_revision"]]
                uncertain = sum(bool(r.get("send_uncertain")) for r in pending)
                failed = sum(bool(r.get("last_error")) for r in pending)
                return f"Tracked tournaments: {len(rows)}\nDelivered: {len(rows)-len(pending)}\nPending: {len(pending)}\nFailed: {failed}\nUncertain: {uncertain}" + suffix
            return job_summary(rows, name == "failed") + suffix
        if name == "pause":
            state["paused"] = True
            async with lock:
                pass
            return "Publishing paused. Any previously claimed job has finished. Restart resets pause."
        if name == "resume":
            state["paused"] = False
            return "Publishing resumed."
        if name in ("retry", "sync", "reconcile"):
            expected = 2 if name == "reconcile" else 1
            if len(args) != expected:
                return f"Usage: /{name} <tournament UUID>" + (" <message ID|none>" if expected == 2 else "")
            try:
                earning_id = str(UUID(args[0]))
            except ValueError:
                return "Invalid tournament UUID."
            async with lock:
                if name != "reconcile":
                    ok = await db.reschedule(earning_id, sync=name == "sync")
                    return "Job queued." if ok else "Not queued: missing, already delivered, leased or uncertain. Use /failed to inspect."
                if args[1].lower() == "none":
                    ok = await db.reconcile(earning_id)
                else:
                    try:
                        message_id = int(args[1])
                        if message_id <= 0:
                            raise ValueError
                    except ValueError:
                        return "Use a positive message ID or none."
                    # Only accept an existing photo with the exact tournament marker in the configured channel.
                    msg = await client.get_messages(CHANNEL_ID, message_id)
                    if not msg or msg.empty or not msg.photo or not (msg.caption or "").endswith("ID: " + earning_id):
                        return "Message not found or tournament marker does not match."
                    ok = await db.reconcile(earning_id, CHANNEL_ID, message_id)
                return "Reconciliation accepted; worker will synchronize." if ok else "Not reconciled: job missing, leased or not uncertain."
        return HELP

    async def message_handler(_, message):
        if not authorized(message, getattr(message.from_user, "id", None)):
            return
        try:
            parts = message.command or []
            if not parts:
                return
            answer = await action(parts[0].lower(), parts[1:])
        except Exception:
            answer = "Operation failed. Check the worker logs and try again."
        await message.reply_text(answer, parse_mode=ParseMode.DISABLED, reply_markup=menu())

    async def callback_handler(_, query):
        if not authorized(query.message, getattr(query.from_user, "id", None)):
            await query.answer()
            return
        await query.answer()
        try:
            name = query.data.split(":", 1)[1]
            answer = await action(name, [])
        except Exception:
            answer = "Operation failed. Check the worker logs and try again."
        await query.message.reply_text(answer, parse_mode=ParseMode.DISABLED, reply_markup=menu())

    commands = [command for command, _ in COMMANDS]
    client.add_handler(MessageHandler(message_handler, filters.private & filters.user(OWNER_ID) & filters.command(commands)))
    client.add_handler(CallbackQueryHandler(callback_handler, filters.regex(r"^owner:(status|stats|queue|failed|pause|resume|help)$")))
