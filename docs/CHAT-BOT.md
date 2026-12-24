# Chat bot: the workspace in Telegram and WhatsApp

Founders can work on their ideas from a chat, with no laptop and no files to carry.
They ask for the next step, log what they learned, and say `deck` to get the pitch deck as a file.

## What a founder can send

| Message | What happens |
| --- | --- |
| `link 123456` | Links the chat to the account (code from Settings → Chat, valid 10 minutes, single use) |
| `next` | The next step of the current idea, with official links |
| `done [note]` | Marks that step done and shows the one after |
| `draft` | The agent drafts the next agent task (angles, assumptions, interview script, BOM...) |
| `log yes: ...` / `log no: ...` / `log ...` | Adds a finding to the evidence log (supports / goes against / unclear) |
| `due` | Filings due in the next month, worked out from the business profile (form, GST, staff, TDS) |
| `guide [name]` | Do-it-yourself steps for a filing: documents to keep ready, steps, mistakes, official portal |
| `filed <reference>` | Marks the next due filing done and keeps its ARN/SRN |
| `brief` | A one-page PDF to take to a CA, CSC or DIC |
| `language telugu` / `language hindi` / `language english` | Replies in that language (help is hand-translated; the rest is machine-translated and cached). Commands stay in English |
| voice note | Transcribed (Whisper on Groq, or your own server via ASR_URL), shown as "Heard: ...", then handled like a typed message |
| `deck` | Pitch deck as a .pptx file, built from the idea, journey and evidence |
| `plan` | One-page plan as a PDF |
| `site`, `posters`, `enquiries`, `stages` | Website link, where posters are, latest enquiries, journey summary |
| `go` / `pivot` / `stop` | Decide at a checkpoint |
| `ideas`, `use 2` | List ideas and switch between them |
| `idea <text>` | Start a new idea (reviewed in the background) |
| anything else | Answered by the LLM from this idea's facts, with a rules fallback |

Commands are matched by rules first, so they are instant and work with no AI.
Group chats are ignored: the workspace is personal. Each chat is limited to `CHAT_MAX_PER_MIN` messages a minute (default 20).

## Telegram (free, recommended first)

1. Create a bot with @BotFather and copy the token.
2. Set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (without @) and `TELEGRAM_WEBHOOK_SECRET` (any long random string).
3. Hosted (Render): set `PUBLIC_URL` to the https address and run `node scripts/telegram-webhook.js` once.
   Laptop or spare PC with no public address: set `TELEGRAM_POLLING=1` instead; the server polls Telegram.

Every webhook call is checked against the secret Telegram sends in `X-Telegram-Bot-Api-Secret-Token`.
Files are uploaded straight into the chat.

## WhatsApp Cloud API

Needs a Meta business app with a WhatsApp phone number.

1. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_DISPLAY_NUMBER`.
2. In the Meta app, set the webhook to `{PUBLIC_URL}/bots/whatsapp` with the same verify token, and subscribe to `messages`.

Every POST is checked against `X-Hub-Signature-256` (HMAC-SHA256 of the raw body with the app secret).
Files are sent as signed download links (`/files/<token>`, valid 24 hours), so `PUBLIC_URL` must be public https.
Meta's rules apply: replies are free inside the 24-hour window after the founder writes; messages you start need approved templates.

## Security

- The link code is stored only as a SHA-256 hash and expires after 10 minutes (MongoDB TTL index).
- File links are HMAC-signed over user, idea, document type and expiry (`FILE_LINK_SECRET`, else `JWT_SECRET`).
- Unlinking from Settings → Chat or sending `unlink` cuts the chat off at once.
