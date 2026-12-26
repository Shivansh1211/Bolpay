import json
import unittest
from unittest.mock import patch, Mock

import app


class WebhookTests(unittest.TestCase):
    def setUp(self):
        self.key = patch.object(app, "CONTROL_KEY", "test-control")
        self.key.start()
        app.orders["test"] = {"order_amount": 10, "cf_order_id": "ref"}
        self.client = app.app.test_client()

    def tearDown(self):
        self.key.stop()
        app.orders.pop("test", None)

    @patch("requests.post")
    def test_duplicate_reuses_signed_payload(self, post):
        post.return_value = Mock(status_code=200, headers={})
        self.client.post("/webhook/send", headers={"X-Mock-Control-Key": "test-control"}, json={
            "order_id": "test", "order_status": "PAID", "scenario": "duplicate"
        })
        self.assertEqual(post.call_count, 2)
        self.assertEqual(post.call_args_list[0], post.call_args_list[1])

    @patch("requests.post")
    def test_distinct_events_have_distinct_ids(self, post):
        post.return_value = Mock(status_code=200, headers={})
        for _ in range(2):
            self.client.post("/webhook/send", headers={"X-Mock-Control-Key": "test-control"}, json={"order_id": "test", "order_status": "PAID"})
        ids = [json.loads(call.kwargs["data"])["event_id"] for call in post.call_args_list]
        self.assertEqual(len(set(ids)), 2)

    def test_public_control_and_shared_checkout_are_disabled(self):
        self.assertEqual(self.client.post("/webhook/send", json={"order_id": "test"}).status_code, 403)
        with patch.object(app, "LOCAL_CHECKOUT", False):
            self.assertEqual(self.client.post("/checkout/anything/pay").status_code, 403)

    @patch("requests.post")
    def test_admin_replay_has_same_event_id(self, post):
        post.return_value = Mock(status_code=200, text="ok")
        with patch.object(app, "ADMIN_PASSWORD", "test-admin"):
            response = self.client.post("/admin/attack/duplicate", auth=("admin", "test-admin"),
                                        json={"order_id": "test"})
        self.assertEqual(response.status_code, 200)
        payloads = [json.loads(call.kwargs["data"]) for call in post.call_args_list]
        self.assertEqual(len(payloads), 2)
        self.assertTrue(payloads[0]["event_id"])
        self.assertEqual(payloads[0]["event_id"], payloads[1]["event_id"])


if __name__ == "__main__":
    unittest.main()
