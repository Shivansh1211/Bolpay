import unittest

import app


class CheckoutPreviewTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()

    def test_preview_renders_sample_order_and_demo_labels(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True)
        self.assertIn("Chai Corner", page)
        self.assertIn("Demo mode", page)
        self.assertIn("No payment was made", page)

    def test_preview_stylesheet_is_available(self):
        with self.client.get("/static/checkout.css") as response:
            self.assertEqual(response.status_code, 200)
            self.assertIn("#154c3d", response.get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()
