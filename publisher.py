import asyncio
from datetime import datetime
from zoneinfo import ZoneInfo
from pyrogram.enums import ParseMode
from pyrogram import utils
from pyrogram.types import InputMediaPhoto
from pyrogram.errors import MessageNotModified, MessageIdInvalid
from image_processor import compose
from config import CHANNEL_ID

# Pyrogram 2.0.106 predates newer Telegram channel IDs. Extend its
# channel classification range before resolving a cold-session peer.
utils.MIN_CHANNEL_ID = min(utils.MIN_CHANNEL_ID, -1007852516352)

def money(value):
    n = int(value or 0)
    return f"{'-' if n < 0 else ''}₹{abs(n)//100:,}.{abs(n)%100:02d}"

def signed_shares(record, allocations):
    """Match the website: divide defeat fees by the recorded roster in player_id order."""
    if record.get("tournament_result") != "lost" or not allocations:
        return [int(row["share_paise"]) for row in allocations]
    fee = int(record.get("entry_fee_paise") or 0)
    base, remainder = divmod(fee, len(allocations))
    return [-(base + (i < remainder)) for i in range(len(allocations))]

def caption(record, allocations):
    date = datetime.fromisoformat(record["earned_at"].replace("Z","+00:00")).astimezone(ZoneInfo("Asia/Kolkata"))
    result = record["tournament_result"]
    lines = [
        "🏆 FREE FIRE MAX | TOURNAMENT",
        str(record.get("tournament_name") or "Tournament")[:120],
        f"Result: {result.upper()} | Position: {record.get('position') or '—'}",
        date.strftime("%d %b %Y, %I:%M %p IST"),
        f"Prize: {money(record.get('prize_money_paise'))}",
        f"Entry fee: {money(record.get('entry_fee_paise'))}",
        f"Team net: {money(record.get('team_net_paise'))}",
        f"Player net: {money(sum(signed_shares(record, allocations)))}",
        "", "Player distributions:",
    ]
    if result == "lost":
        lines.append("Defeat fees deducted from player balances.")
    for row, share in zip(allocations, signed_shares(record, allocations)):
        line = f"• {str(row['player_name_snapshot'])[:60]}: {money(share)}"
        if len("\n".join(lines+[line])) > 780:
            lines.append("… remaining players: see website")
            break
        lines.append(line)
    if not allocations:
        lines.append("None")
    notes = str(record.get("description") or "").strip()
    if notes:
        lines.append("Notes: "+notes[:120])
    suffix = "\nID: " + str(record["id"])
    budget = 1024 - len(suffix.encode("utf-16-le")) // 2
    body = "\n".join(lines)
    return body.encode("utf-16-le")[:budget * 2].decode("utf-16-le", errors="ignore") + suffix

async def publish(client, db, record, allocations, job):
    if job.get('send_uncertain'):
        raise RuntimeError('Telegram send requires manual reconciliation')
    channel = int(record.get("telegram_channel_id") or CHANNEL_ID)
    message = record.get("telegram_message_id")
    if record["status"] != "active":
        if message:
            await client.delete_messages(channel, int(message))
        return None, None
    # Resolve before recording a send intent: a failed peer lookup cannot send a post.
    await client.resolve_peer(channel if message else CHANNEL_ID)
    images = []
    for key in ("standings_path", "certificate_path"):
        if record.get(key):
            images.append(await db.image(record[key]))
    photo = await asyncio.to_thread(compose, images)
    try:
        body = caption(record, allocations)
        if message:
            try:
                await client.edit_message_media(channel, int(message), InputMediaPhoto(photo, caption=body, parse_mode=ParseMode.DISABLED))
                return channel, int(message)
            except MessageNotModified:
                return channel, int(message)
            except MessageIdInvalid:
                photo.seek(0)
        # Telegram send and database acknowledgement are not one atomic transaction.
        if not await db.begin_send(job):
            raise RuntimeError('Telegram send intent rejected')
        sent = await client.send_photo(CHANNEL_ID, photo, caption=body, parse_mode=ParseMode.DISABLED)
        return CHANNEL_ID, sent.id
    finally:
        photo.close()
