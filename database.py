from urllib.parse import quote
import aiohttp
from config import SUPABASE_URL, SUPABASE_KEY

class Database:
    def __init__(self, session: aiohttp.ClientSession):
        self.session = session
        self.headers = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}

    async def request(self, method, path, headers_override=None, **kwargs):
        headers = {**self.headers, **(headers_override or {})}
        async with self.session.request(method, SUPABASE_URL + path, headers=headers, **kwargs) as response:
            if response.status >= 400:
                # Avoid logging URLs, credentials or response bodies.
                raise RuntimeError(f"Supabase request failed ({response.status})")
            if response.status == 204:
                return None
            return await response.json()

    async def claim(self):
        return await self.request("POST", "/rest/v1/rpc/claim_telegram_job", json={})

    async def begin_send(self, job):
        return await self.request("POST", "/rest/v1/rpc/begin_telegram_send", json={
            "p_earning_id": job["earning_id"], "p_lease_token": job["lease_token"]
        })

    async def finish(self, job, channel=None, message=None, error=None):
        return await self.request("POST", "/rest/v1/rpc/finish_telegram_job", json={
            "p_earning_id": job["earning_id"], "p_lease_token": job["lease_token"],
            "p_revision": job["revision"], "p_channel_id": channel,
            "p_message_id": message, "p_error": error,
        })

    async def tournament(self, earning_id):
        rows = await self.request("GET", "/rest/v1/earnings", params={"id": f"eq.{earning_id}", "select": "*"})
        if len(rows) != 1:
            raise RuntimeError("Tournament record unavailable")
        allocations = await self.request("GET", "/rest/v1/earning_allocations", params={
            "earning_id": f"eq.{earning_id}", "select": "player_name_snapshot,share_paise", "order": "created_at,id",
        })
        return rows[0], allocations

    async def image(self, path):
        url = SUPABASE_URL + "/storage/v1/object/authenticated/tournament-evidence/" + quote(path, safe="/")
        async with self.session.get(url, headers=self.headers) as response:
            if response.status != 200:
                raise RuntimeError(f"Evidence download failed ({response.status})")
            data = bytearray()
            async for chunk in response.content.iter_chunked(65536):
                data.extend(chunk)
                if len(data) > 10 * 1024 * 1024:
                    raise RuntimeError("Evidence exceeds size limit")
            return bytes(data)

    async def jobs(self):
        # Page explicitly rather than relying on PostgREST's default row limit.
        rows = []
        for offset in range(0, 5000, 100):
            page = await self.request("GET", "/rest/v1/telegram_outbox", params={
                "select": "earning_id,revision,delivered_revision,attempts,last_error,send_uncertain,lease_until,next_attempt_at",
                "order": "earning_id", "limit": 100, "offset": offset,
            })
            rows.extend(page)
            if len(page) < 100:
                return rows, False
        return rows, True

    async def job(self, earning_id):
        rows = await self.request("GET", "/rest/v1/telegram_outbox", params={
            "earning_id": f"eq.{earning_id}", "select": "*"
        })
        return rows[0] if rows else None

    async def patch_job(self, job, values, uncertain=False):
        # Compare-and-swap against the exact observed revision and lease state.
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc).isoformat()
        rows = await self.request("PATCH", "/rest/v1/telegram_outbox", params={
            "earning_id": f"eq.{job['earning_id']}",
            "revision": f"eq.{job['revision']}",
            "delivered_revision": f"eq.{job['delivered_revision']}",
            "send_uncertain": f"eq.{str(uncertain).lower()}",
            "or": f"(lease_until.is.null,lease_until.lt.{now})",
        }, json=values, headers_override={"Prefer": "return=representation"})
        return rows[0] if rows else None

    async def reschedule(self, earning_id, sync=False):
        from datetime import datetime, timezone
        job = await self.job(earning_id)
        if not job or job["send_uncertain"]:
            return False
        if not sync and job["revision"] <= job["delivered_revision"]:
            return False
        values = {"next_attempt_at": datetime.now(timezone.utc).isoformat(),
                  "attempts": 0, "last_error": None, "lease_token": None, "lease_until": None}
        if sync:
            values["revision"] = job["revision"] + 1
        return bool(await self.patch_job(job, values))

    async def reconcile(self, earning_id, channel_id=None, message_id=None):
        # The owner must verify the destination message, or explicitly confirm it is absent.
        # Acquire a lease and increment revision BEFORE acknowledging an existing post:
        # even if the process dies after acknowledgement, a fresh edit remains queued.
        from datetime import datetime, timezone, timedelta
        from uuid import uuid4
        job = await self.job(earning_id)
        if not job or not job["send_uncertain"]:
            return False
        now = datetime.now(timezone.utc)
        if message_id is None:
            return bool(await self.patch_job(job, {
                "send_uncertain": False, "lease_token": None, "lease_until": None,
                "next_attempt_at": now.isoformat(), "last_error": None, "attempts": 0,
            }, uncertain=True))
        lease = str(uuid4())
        claimed = await self.patch_job(job, {
            "lease_token": lease, "lease_until": (now + timedelta(minutes=5)).isoformat(),
            "revision": job["revision"] + 1,
        }, uncertain=True)
        if not claimed:
            return False
        claimed["revision"] = job["revision"]
        return bool(await self.finish(claimed, channel_id, message_id))
