"""Chart analysis through the Claude API (paid; enabled by LLM_PROVIDER=claude_api)."""

import base64
import io
import json
import logging
from typing import Annotated, Any

import anthropic
from anthropic import transform_schema
from PIL import Image
from pydantic import Field, ValidationError

from finchart_api.domain.analysis import ChartAnalysis, VisionResult
from finchart_api.imaging import load_image
from finchart_api.llm.base import VisionProviderError
from finchart_api.llm.prompt import build_rules, pixel_bbox_rule

log = logging.getLogger("finchart.vision")

# The API downsizes larger images itself; staying inside these limits keeps the pixel
# grid the model answers in identical to the one we sent.
MAX_SIDE_PX = 1568
MAX_PIXELS = 1_150_000
MAX_OUTPUT_TOKENS = 16_000

INSTRUCTION = "이 차트 스크린샷을 주어진 JSON 스키마로 분석한다."


class PixelChartAnalysis(ChartAnalysis):
    """Same fields as ChartAnalysis, but bbox is in pixels of the image sent."""

    bbox: Annotated[list[Annotated[int, Field(ge=0)]], Field(min_length=4, max_length=4)]


def fit_for_vision(data: bytes) -> tuple[bytes, int, int]:
    img = load_image(data)
    scale = min(1.0, MAX_SIDE_PX / max(img.size), (MAX_PIXELS / (img.width * img.height)) ** 0.5)
    if scale < 1.0:
        size = (max(1, int(img.width * scale)), max(1, int(img.height * scale)))
        img = img.resize(size, Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue(), img.width, img.height


def to_grid(bbox: list[int], width: int, height: int) -> list[int]:
    """Pixel [ymin, xmin, ymax, xmax] to the 0-1000 grid the cropper expects."""
    ymin, xmin, ymax, xmax = bbox
    scaled = (ymin * 1000 / height, xmin * 1000 / width, ymax * 1000 / height, xmax * 1000 / width)
    return [min(max(round(v), 0), 1000) for v in scaled]


class ClaudeVisionProvider:
    def __init__(
        self, api_key: str, model: str, client: anthropic.AsyncAnthropic | None = None
    ) -> None:
        self._api_key = api_key
        self._client = client
        self._model = model
        self._schema = transform_schema(PixelChartAnalysis)

    def _get_client(self) -> anthropic.AsyncAnthropic:
        # Created lazily so the app can boot (e.g. for /api/health) without a key.
        if self._client is None:
            if not self._api_key:
                raise VisionProviderError("ANTHROPIC_API_KEY is not configured")
            # The SDK retries rate limits, overloads and 5xx responses itself.
            self._client = anthropic.AsyncAnthropic(api_key=self._api_key, max_retries=3)
        return self._client

    async def analyze(self, image_bytes: bytes) -> VisionResult:
        png, width, height = fit_for_vision(image_bytes)
        message = await self._request(png, width, height)
        if message.stop_reason in ("refusal", "max_tokens"):
            raise VisionProviderError(f"{self._model} stopped: {message.stop_reason}")
        text = "".join(block.text for block in message.content if block.type == "text")
        try:
            raw = json.loads(text)
            pixel = PixelChartAnalysis.model_validate(raw)
            fields = pixel.model_dump()
            fields["bbox"] = to_grid(pixel.bbox, width, height)
            analysis = ChartAnalysis.model_validate(fields)
        except (json.JSONDecodeError, ValidationError) as exc:
            raise VisionProviderError(f"invalid structured output from {self._model}") from exc
        log.info(
            "analyzed with %s: %s in, %s out",
            message.model,
            message.usage.input_tokens,
            message.usage.output_tokens,
        )
        return VisionResult(analysis=analysis, model=message.model, raw=raw)

    async def _request(self, png: bytes, width: int, height: int) -> Any:
        image = base64.standard_b64encode(png).decode("ascii")
        try:
            return await self._get_client().messages.create(
                model=self._model,
                max_tokens=MAX_OUTPUT_TOKENS,
                system=build_rules(pixel_bbox_rule(width, height)),
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "image",
                                "source": {
                                    "type": "base64",
                                    "media_type": "image/png",
                                    "data": image,
                                },
                            },
                            {"type": "text", "text": INSTRUCTION},
                        ],
                    }
                ],
                output_config={"format": {"type": "json_schema", "schema": self._schema}},
            )
        except anthropic.APIError as exc:
            raise VisionProviderError(f"Claude request failed: {exc}") from exc
