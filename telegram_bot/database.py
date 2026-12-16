from urllib.parse import quote
import aiohttp
from config import SUPABASE_URL, SUPABASE_KEY

class Database:
    def __init__(self, session: aiohttp.ClientSession):
        self.session = session
        self.headers = {"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"}

    async def request(self, method, path, **kwargs):
        async with self.session.request(method, SUPABASE_URL + path, headers=self.headers, **kwargs) as response:
            if response.status >= 400:
                # Avoid logging URLs, credentials or response bodies.
                raise RuntimeError(f"Supabase request failed ({response.status})")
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
