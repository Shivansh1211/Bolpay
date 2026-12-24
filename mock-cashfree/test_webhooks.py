import json
import unittest
from unittest.mock import patch, Mock

import app


class WebhookTests(unittest.TestCase):
    def setUp(self):
        app.orders["test"] = {"order_amount": 10, "cf_order_id": "ref"}
        self.client = app.app.test_client()

    def tearDown(self):
        app.orders.pop("test", None)

    @patch("requests.post")
    def test_duplicate_reuses_signed_payload(self, post):
        post.return_value = Mock(status_code=200, headers={})
        self.client.post("/webhook/send", json={
            "order_id": "test", "order_status": "PAID", "scenario": "duplicate"
        })
        self.assertEqual(post.call_count, 2)
        self.assertEqual(post.call_args_list[0], post.call_args_list[1])

    @patch("requests.post")
    def test_distinct_events_have_distinct_ids(self, post):
        post.return_value = Mock(status_code=200, headers={})
        for _ in range(2):
            self.client.post("/webhook/send", json={"order_id": "test", "order_status": "PAID"})
        ids = [json.loads(call.kwargs["data"])["event_id"] for call in post.call_args_list]
        self.assertEqual(len(set(ids)), 2)


if __name__ == "__main__":
    unittest.main()
