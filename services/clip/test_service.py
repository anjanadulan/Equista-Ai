import json
import unittest

from service import MODEL_VERSION, HttpError, authorize, embed


class FakeModel:
    def text(self, value):
        self.received = value
        return [1.0] + [0.0] * 511

    def image(self, value):
        self.received = value
        return [0.0, 1.0] + [0.0] * 510


class ClipServiceTests(unittest.TestCase):
    def test_requires_bearer_token_and_matching_version(self):
        self.assertTrue(authorize("Bearer sample-token", "sample-token"))
        self.assertFalse(authorize(None, "sample-token"))
        self.assertFalse(authorize("Bearer wrong", "sample-token"))
        with self.assertRaises(HttpError) as error:
            embed(FakeModel(), "/v1/text", "old-version", "application/json", b"{}")
        self.assertEqual(error.exception.status, 409)

    def test_embeds_text_and_raw_photo_in_separate_requests(self):
        model = FakeModel()
        result = embed(model, "/v1/text", MODEL_VERSION, "application/json",
                       json.dumps({"text": "blue bottle"}).encode())
        self.assertEqual(model.received, "blue bottle")
        self.assertEqual(result["modelVersion"], MODEL_VERSION)
        self.assertEqual(len(result["embedding"]), 512)
        image = embed(model, "/v1/image", MODEL_VERSION, "image/webp", b"approved webp bytes")
        self.assertEqual(model.received, b"approved webp bytes")
        self.assertEqual(image["embedding"][1], 1.0)

    def test_rejects_bad_payloads_without_running_model(self):
        model = FakeModel()
        for media_type, body in [
            ("text/plain", b"hello"), ("application/json", b"{}"),
            ("application/json", b'{"text":"   "}'), ("application/json", b'{"text":"x","id":"y"}'),
        ]:
            with self.assertRaises(HttpError):
                embed(model, "/v1/text", MODEL_VERSION, media_type, body)
        self.assertFalse(hasattr(model, "received"))
