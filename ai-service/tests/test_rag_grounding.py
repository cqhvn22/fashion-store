import unittest
from unittest.mock import MagicMock, patch
from uuid import UUID

from fastapi import HTTPException

from app.services.conversation import catalog_count_question, shopping_followup
from app.services.grounding import cite_sources, normalize_answer
from app.services.inventory import query_live_inventory
from app.services.knowledge import split_content
from app.services.products import refresh_live_products, replace_source


def variant(color, size, price, stock):
    return {"isActive": True, "color": color, "size": size, "price": price, "stockQuantity": stock}


class VerifiedCatalogTests(unittest.TestCase):
    @patch("app.services.products.httpx.Client")
    def test_color_size_and_budget_match_the_same_live_variant(self, client):
        response = MagicMock(status_code=200)
        response.json.return_value = {"data": {"name": "Áo phông", "variants": [
            variant("Đen", "S", 90000, 5), variant("Xanh", "M", 100000, 2),
            variant("Đen", "M", 130000, 4), variant("Đen", "M", 70000, 0),
        ]}}
        client.return_value.__enter__.return_value.get.return_value = response
        item = {"source": "catalog", "slug": "ao-phong"}
        self.assertEqual(refresh_live_products([item], "áo màu đen size M dưới 120k"), [])
        rows = refresh_live_products([item], "áo màu đen size M không quá 130k")
        self.assertEqual((rows[0]["colors"], rows[0]["sizes"], rows[0]["price"]), (["Đen"], ["M"], 130000))

    @patch("app.services.inventory.httpx.Client")
    def test_stock_uses_catalog_available_quantity_and_live_price(self, client):
        product_id = "10000000-0000-4000-8000-000000000001"
        response = MagicMock(status_code=200)
        response.json.return_value = {"data": {
            "id": product_id, "slug": "ao", "name": "Áo",
            "variants": [variant("Đen", "M", 120000, 3), variant("Trắng", "M", 80000, 8)],
        }}
        http = client.return_value.__enter__.return_value
        http.get.return_value = response
        result = query_live_inventory(str(UUID(product_id)), "còn màu đen size M không?")
        self.assertEqual((result["total_stock"], result["price"]), (3, 120000))
        http.get.return_value = MagicMock(status_code=404)
        self.assertIsNone(query_live_inventory(product_id, "còn hàng không?"))
        http.get.return_value.raise_for_status.side_effect = ValueError("bad response")
        http.get.return_value.status_code = 500
        with self.assertRaises(HTTPException) as caught:
            query_live_inventory(product_id, "còn hàng không?")
        self.assertEqual(caught.exception.status_code, 503)


class GroundingTests(unittest.TestCase):
    def test_citations_are_independent_of_retrieval_order_and_reject_unknown_refs(self):
        sources = cite_sources([{"kind": "knowledge", "title": "Chính sách"},
                                {"kind": "product", "title": "Áo"}])
        self.assertEqual([source["citation"] for source in sources], ["TL1", "SP1"])
        text = normalize_answer("Áo [sp1] [SP99]. [Xem](https://example.org) [TL1]", sources)
        self.assertIn("[SP1]", text)
        self.assertIn("[TL1]", text)
        self.assertNotIn("SP99", text)
        self.assertNotIn("https://", text)

    def test_short_filter_uses_previous_shopping_goal(self):
        history = [{"role": "user", "content": "Mình cần tìm áo khoác"},
                   {"role": "assistant", "content": "Bạn muốn mức giá nào?"}]
        self.assertEqual(shopping_followup("dưới 300k", history),
                         "dưới 300k. Sản phẩm đang tìm: Mình cần tìm áo khoác")
        self.assertFalse(catalog_count_question("Áo khoác có bao nhiêu sản phẩm?"))

    @patch("app.services.products.connection")
    @patch("app.services.products.embed", side_effect=[[[0.5]] * 12, RuntimeError("Ollama unavailable")])
    def test_sync_keeps_old_snapshot_if_a_later_embedding_batch_fails(self, embed, connection):
        db = connection.return_value.__enter__.return_value
        db.execute.return_value.fetchall.return_value = []
        records = [{"source": "catalog", "source_id": str(i), "name": f"Áo {i}",
                    "category": "Áo", "price": 90000} for i in range(13)]
        with self.assertRaises(RuntimeError):
            replace_source("catalog", records)
        self.assertEqual(embed.call_count, 2)
        self.assertEqual(db.execute.call_count, 1)  # Existing snapshot read only.

    def test_chunks_preserve_words_at_normal_boundaries(self):
        text = " ".join(f"word{i}" for i in range(60))
        chunks = split_content(text, size=54, overlap=14)
        self.assertGreater(len(chunks), 1)
        self.assertEqual(set(" ".join(chunks).split()), set(text.split()))
        self.assertTrue(all(0 < len(chunk) <= 54 for chunk in chunks))
