<p align="center">
  <img src="apps/web/public/favicon.svg" width="56" alt="" />
</p>

<h1 align="center">finchart-notes</h1>

<p align="center">
  Drop a financial chart screenshot and get a clean crop with a short read of the chart.<br />
  Drop a news PDF and read it side by side with a Korean translation you can question and fix.
</p>

<p align="center">
  <a href="https://finchart-notes.duckdns.org">finchart-notes.duckdns.org</a>
</p>

---

## Charts

The home screen asks one thing first: chart analysis or news translation. For charts, drag a screenshot onto the upload bar and pick a board. A vision model finds the main chart on the page, the server crops it, and the card fills in with a title and a few takeaways.

<p align="center">
  <img src="docs/assets/web.gif" width="760" alt="A screenshot is dragged onto the upload bar; a new card zooms to the chart and gets its title" />
</p>

## News translation

Switch the home screen to news translation, pick a category and drop a news PDF. The article is translated page by page in the background, then opens with the original and the Korean translation paragraph by paragraph, side by side.

<p align="center">
  <img src="docs/assets/translate.gif" width="760" alt="On the home screen the switch moves to news translation, a PDF is dropped, a row translates and opens as original and Korean side by side" />
</p>

## Ask about a translation

When small print or a blurry scan made part of the PDF hard to read, the article says so. Open the assistant, pick the paragraph that looks wrong and say what is off. It reads that page of the PDF again, answers, and fixes the paragraph in place; every fix can be reverted.

<p align="center">
  <img src="docs/assets/chat.gif" width="760" alt="The assistant opens with a reading problem on page 2; a paragraph is picked, a question sent, and the wrong figure in the translation is corrected" />
</p>

## From Telegram

Send the same screenshot to the bot with a `#board` tag, or tap one of your boards. The card is waiting on the web when you get back to your desk.

<p align="center">
  <img src="docs/assets/telegram.gif" width="760" alt="A chart sent to the Telegram bot comes back as a summary and lands on the board" />
</p>

## Features

- **Automatic cropping:** Claude returns the bounding box of the main chart, and Pillow crops it with a little padding. EXIF is stripped and the result is stored as WebP.
- **Commentary on every card:** title, chart type, period and key takeaways, all editable.
- **Boards:** five sector boards to start with (semiconductors, IT, batteries, bio, finance). Rename them, pin cards, and drag cards between boards (with undo).
- **Home:** one switch between chart analysis and news translation, each with its upload bar and recent items that come into focus as you scroll. Keyword search covers whichever side is open.
- **PDF export:** pick a date range (one month by default) or check individual cards. Each page holds two cards with their notes.
- **News translation:** upload a news PDF on the web or send it to the bot. Every page is translated separately and stitched back together, original and Korean side by side, with a three-point summary. The original PDF is kept alongside.
- **Translation categories:** six to start with (macro, semiconductors, IT, batteries, bio, finance). Upload straight into one, move articles between them, pin the ones you keep coming back to.
- **Translation assistant:** problems reading the PDF (small text, low resolution) are reported per page. Ask about selected paragraphs; the model rereads their pages and fixes the text, and any fix can be reverted.
- **Sharing:** send a chart (cropped image and notes) or an article (headline and summary) to KakaoTalk, Telegram or any app in the system share sheet, or copy it.
- **Telegram bot:** link your account with a QR code. Send photos with `#tag` captions, or pick a board from inline buttons.
- **Accounts:** username and password sign-up with argon2 hashes, httpOnly session cookies, same-origin checks, rate limits and daily quotas for analyses, translations and assistant questions.

## Stack

| | |
| --- | --- |
| Web | React 19, Vite, TypeScript, Tailwind CSS v4, TanStack Query, Radix, Motion |
| API | FastAPI on Python 3.12 (uv), SQLite, Pillow, pypdf, anthropic (google-genai as an alternative) |
| Models | Claude Haiku 5.5 with structured output, for charts (pixel bounding boxes), news (one request per PDF page) and the translation assistant. The Gemini free tier remains as an alternative chart provider |
| Hosting | One Oracle Cloud Always Free VM, Docker Compose, Caddy (automatic HTTPS), DuckDNS |
| CI/CD | GitHub Actions → GHCR → SSH deploy |
| Backups | Daily SQLite and image snapshots to Oracle Object Storage, 7 kept |

## Running costs

Everything except the model runs in free tiers: an Always Free Micro VM, a DuckDNS subdomain, Caddy's Let's Encrypt certificates, GHCR and GitHub Actions, and Object Storage within the Always Free allowance.

The Claude API is the one paid part, billed per token. A chart analysis costs about a tenth of a cent on Haiku 5.5. Daily per-user limits on analyses, translations and assistant questions, upload and page caps, and an allow-list of usernames keep the bill bounded. Setting `LLM_PROVIDER=gemini` moves chart analysis to the Gemini free tier.

## Local development

```bash
# API (http://localhost:8000)
cp .env.example apps/api/.env   # add ANTHROPIC_API_KEY
cd apps/api && uv sync && uv run finchart-api

# Web (http://localhost:5173, proxies /api to the API)
cd apps/web && npm install && npm run dev
```

To try the bot locally, set `TELEGRAM_MODE=polling` with a bot token from BotFather.

The demo GIFs are animated mock-ups built in [`showcase/`](showcase) with the Stageshow kit; `node scripts/record.mjs "<dev url>/?capture=news" --out ../docs/assets/translate.gif` re-records one.

Checks:

```bash
cd apps/api && uv run ruff check . && uv run mypy src tests && uv run pytest -q
cd apps/web && npm run lint && npm run typecheck
```

## Deployment

Pushing to `main` runs CI, builds the image, pushes it to GHCR and redeploys the VM over SSH. [`docs/DEPLOY.md`](docs/DEPLOY.md) covers first-time VM setup, environment variables, the Telegram webhook and restoring backups. [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how the pieces fit together
