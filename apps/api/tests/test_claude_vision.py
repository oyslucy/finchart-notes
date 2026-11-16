import io
import json
from types import SimpleNamespace
from typing import Any

import pytest
from PIL import Image

from finchart_api.llm.base import VisionProviderError
from finchart_api.llm.claude_vision import ClaudeVisionProvider, fit_for_vision, to_grid

from .conftest import make_analysis, make_png


def _client(text: str, stop_reason: str = "end_turn") -> Any:
    message = SimpleNamespace(
        model="claude-haiku-5-5",
        stop_reason=stop_reason,
        content=[
            SimpleNamespace(type="thinking", thinking=""),
            SimpleNamespace(type="text", text=text),
        ],
        usage=SimpleNamespace(input_tokens=1500, output_tokens=400),
    )
    calls: list[dict[str, Any]] = []

    async def create(**kwargs: Any) -> Any:
        calls.append(kwargs)
        return message

    return SimpleNamespace(messages=SimpleNamespace(create=create), calls=calls)


def _pixel_answer(bbox: list[int]) -> str:
    return json.dumps({**make_analysis().model_dump(), "bbox": bbox})


def test_large_images_are_shrunk_inside_api_limits() -> None:
    png, width, height = fit_for_vision(make_png(3000, 2000))

    with Image.open(io.BytesIO(png)) as img:
        assert img.size == (width, height)
    assert max(width, height) <= 1568
    assert width * height <= 1_150_000
    assert abs(width / height - 1.5) < 0.01


def test_small_images_keep_their_size() -> None:
    _, width, height = fit_for_vision(make_png(1000, 800))

    assert (width, height) == (1000, 800)


def test_pixel_box_maps_to_grid() -> None:
    assert to_grid([200, 100, 700, 600], width=1000, height=800) == [250, 100, 875, 600]
    assert to_grid([0, 0, 900, 1200], width=1000, height=800) == [0, 0, 1000, 1000]


async def test_analyze_sends_image_size_and_converts_bbox() -> None:
    client = _client(_pixel_answer([200, 100, 700, 600]))
    provider = ClaudeVisionProvider(api_key="k", model="claude-haiku-5-5", client=client)

    result = await provider.analyze(make_png(1000, 800))

    assert result.analysis.bbox == [250, 100, 875, 600]
    assert result.raw["bbox"] == [200, 100, 700, 600]
    [call] = client.calls
    assert "1000px" in call["system"] and "800px" in call["system"]
    assert call["messages"][0]["content"][0]["source"]["media_type"] == "image/png"
    assert call["output_config"]["format"]["type"] == "json_schema"


@pytest.mark.parametrize(
    ("text", "stop_reason"),
    [
        ("{}", "refusal"),
        ('{"bbox":', "max_tokens"),
        ("not json", "end_turn"),
        (_pixel_answer([700, 100, 200, 600]), "end_turn"),
    ],
)
async def test_bad_answers_raise(text: str, stop_reason: str) -> None:
    provider = ClaudeVisionProvider(api_key="k", model="m", client=_client(text, stop_reason))

    with pytest.raises(VisionProviderError):
        await provider.analyze(make_png())


async def test_missing_key_is_reported_on_use() -> None:
    provider = ClaudeVisionProvider(api_key="", model="m")

    with pytest.raises(VisionProviderError):
        await provider.analyze(make_png())
