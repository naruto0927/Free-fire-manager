import os
import unittest
from types import SimpleNamespace
os.environ.setdefault("API_ID","1")
os.environ.setdefault("API_HASH","test")
os.environ.setdefault("BOT_TOKEN","test")
os.environ.setdefault("TELEGRAM_CHANNEL_ID","-100123")
os.environ.setdefault("SUPABASE_URL","https://example.invalid")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY","test")
os.environ.setdefault("OWNER_ID","123")
from owner import authorized, job_summary
from pyrogram.enums import ChatType

class OwnerTests(unittest.TestCase):
    def test_owner_private(self):
        self.assertTrue(authorized(SimpleNamespace(chat=SimpleNamespace(type=ChatType.PRIVATE)),123))
    def test_nonowner(self):
        self.assertFalse(authorized(SimpleNamespace(chat=SimpleNamespace(type=ChatType.PRIVATE)),124))
    def test_group(self):
        self.assertFalse(authorized(SimpleNamespace(chat=SimpleNamespace(type=ChatType.GROUP)),123))
    def test_missing(self):
        self.assertFalse(authorized(None,123))
    def test_summary(self):
        rows=[dict(earning_id="a",revision=2,delivered_revision=1,attempts=1,send_uncertain=True,last_error=None),
              dict(earning_id="b",revision=1,delivered_revision=1,attempts=0,send_uncertain=False,last_error=None)]
        self.assertIn("UNCERTAIN",job_summary(rows,True))
        self.assertNotIn("b |",job_summary(rows))

if __name__ == "__main__":
    unittest.main()
