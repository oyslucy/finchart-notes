import os

import pytest

from finchart_api.llm.claude_vision import ClaudeVisionProvider

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(not os.environ.get("ANTHROPIC_API_KEY"), reason="ANTHROPIC_API_KEY not set"),
]


async def test_claude_returns_valid_analysis(png_bytes: bytes) -> None:
    provider = ClaudeVisionProvider(
        api_key=os.environ["ANTHROPIC_API_KEY"],
        model=os.environ.get("VISION_MODEL", "claude-haiku-5-5"),
    )

    result = await provider.analyze(png_bytes)

    assert len(result.analysis.bbox) == 4
