"""Check walkthrough provider options with no network and no inference client."""
import importlib.util
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

source = Path(__file__).resolve().parents[1] / "relevance" / "example.py"
spec = importlib.util.spec_from_file_location("demo_example", source)
example = importlib.util.module_from_spec(spec)
spec.loader.exec_module(example)


class DemoModelOptions(unittest.TestCase):
    def test_walkthrough_preserves_custom_models_and_primary_patchling_settings(self):
        # The published package also accepts older GPTDIFF_* variables.
        provider = SimpleNamespace(
            resolve_api_key=lambda value: value or "legacy-key",
            resolve_base_url=lambda value: value or "https://legacy.test",
        )
        env = {"PATCHLING_LLM_API_KEY": "test-key", "PATCHLING_LLM_BASE_URL": "https://example.test/v1/"}
        reply = {"choices": [{"message": {"content": "yes"}}]}
        for model, effort in [(example.CHEAP_MODEL, "none"), ("xiaomi/mimo-v2.6-flash", "none"), ("xiaomi/mimo-v2.6-pro", "none"), ("my/custom-model", "low")]:
            with self.subTest(model=model), patch.dict("sys.modules", {"patchling": provider}), patch.dict(
                os.environ, env, clear=True
            ), patch.object(example, "post_chat", return_value=reply) as chat:
                _, key, url, result = example.live_filter({"a.py": "a = 1"}, "edit a", model)
                options = chat.call_args.kwargs
                self.assertEqual(options["model"], model)
                self.assertEqual(options["reasoning_effort"], effort)
                self.assertEqual((key, url), ("test-key", "https://example.test/v1/"))
                self.assertEqual(options["api_key"], key)
                self.assertEqual(options["base_url"], url)
                self.assertEqual(result["relevant"], {"a.py": "a = 1"})


if __name__ == "__main__":
    unittest.main()
