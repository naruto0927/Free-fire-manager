import asyncio
import logging
import signal
import time
import aiohttp
from aiohttp import web
from pyrogram import Client
from pyrogram.errors import FloodWait
from config import API_ID, API_HASH, BOT_TOKEN, PORT
from database import Database
from publisher import publish
from owner import register_owner, set_owner_commands

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("tournament-worker")

async def run():
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(sig, stop.set)
    state = {"ready": False, "heartbeat": 0.0, "paused": False}
    lock = asyncio.Lock()
    async def health(_):
        healthy = state["ready"] and time.monotonic()-state["heartbeat"] < 180
        return web.json_response({"status":"ok" if healthy else "unavailable"}, status=200 if healthy else 503)
    app = web.Application()
    app.router.add_get("/health", health)
    app.router.add_get("/", health)
    runner = web.AppRunner(app)
    await runner.setup()
    await web.TCPSite(runner, "0.0.0.0", PORT).start()
    client = Client("tournament-worker", api_id=API_ID, api_hash=API_HASH,
                    bot_token=BOT_TOKEN, in_memory=True, no_updates=False)
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=45)) as session:
            db = Database(session)
            register_owner(client, db, state, lock)
            async with client:
                try:
                    if not await set_owner_commands(client):
                        log.warning("Owner command menu registration returned false")
                except Exception as exc:
                    log.warning("Owner command menu registration failed: %s; use /setcommands after opening the private chat", type(exc).__name__)
                while not stop.is_set():
                    job = None
                    delay = 10
                    try:
                        async with lock:
                            if state["paused"]:
                                await db.request("GET", "/rest/v1/telegram_outbox", params={"select": "earning_id", "limit": 1})
                            else:
                                job = await db.claim()
                                if job:
                                    record, allocations = await db.tournament(job["earning_id"])
                                    channel, message = await asyncio.wait_for(publish(client, db, record, allocations, job), 100)
                                    if not await db.finish(job, channel, message):
                                        log.warning("Job acknowledgement rejected; review publishing state")
                                    delay = 0
                            state.update(ready=True, heartbeat=time.monotonic())
                    except Exception as exc:
                        log.warning("Worker operation failed: %s", type(exc).__name__)
                        if job:
                            try:
                                await db.finish(job, error=type(exc).__name__)
                            except Exception:
                                log.warning("Retry acknowledgement failed; lease will expire")
                        if isinstance(exc, FloodWait):
                            delay = min(max(exc.value, 10), 3600)
                        else:
                            delay = 15
                    if delay:
                        try:
                            await asyncio.wait_for(stop.wait(), delay)
                        except asyncio.TimeoutError:
                            pass
    finally:
        state["ready"] = False
        await runner.cleanup()

if __name__ == "__main__":
    asyncio.run(run())
