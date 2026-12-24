# Bulk Messenger

A web app with two features:

1. **Bulk email** - upload a contact list, write a message, send it through your own SMTP account.
2. **Bulk WhatsApp** - link your WhatsApp by phone number or QR code, upload a contact list, send a message.

```
backend/    Express + MongoDB dispatcher + optional Redis rate limits + Baileys + Nodemailer
frontend/   React + Vite + Tailwind
```

> **WhatsApp warning.** The WhatsApp feature uses Baileys, which is not an official WhatsApp
> integration. WhatsApp can ban numbers that message people who didn't ask to hear from them.
> Only message contacts who have agreed to it. The Meta WhatsApp Business Cloud API is the safe alternative.

## Run it locally

Use Node 24 and MongoDB 7 or 8. Docker Compose can start MongoDB and optional Redis locally.

```bash
# 1. databases
docker compose up -d

# 2. backend
cd backend
cp .env.example .env            # then set JWT_SECRET and ENCRYPTION_KEY
npm ci
npm run dev                     # http://localhost:4000

# 3. frontend (new terminal)
cd frontend
cp .env.example .env
npm ci
npm run dev                     # http://localhost:5173
```

Open http://localhost:5173, create an account, and:

- **Email:** Email -> Set up email (enter your SMTP details, press "Send test email") -> New campaign.
- **WhatsApp:** On mobile, enter your own number with the country code and tap **Get linking code**. In WhatsApp open **Linked devices → Link a device → Link with phone number instead** and enter the code. Return to the browser and choose **New campaign**. On desktop you can also scan the QR code.

To test email without a real provider, run [Mailpit](https://github.com/axllent/mailpit) and set
`ALLOW_PRIVATE_SMTP=true` in `backend/.env`, then use host `localhost`, port `1025`.

## Contact files

Open **Contact lists** to download a converted CSV without saving a list, or use **Upload a file** in either campaign editor. You can also import into an existing list.

1. Choose a channel and upload an Excel workbook (.xlsx), CSV, TSV, delimited UTF-8 text or JSON array of objects. Save older .xls files as .xlsx first. The original file is uploaded for processing on each preview. No list or campaign is created during preview.
2. Pick the worksheet and header row. Map the recipient column and optional name. Review **Extra columns to keep** for personalization fields such as `{{city}}`. Up to 20 extras can be kept. Clear extras to exclude them all.
3. Choose all rows, the first N valid unique recipients, or a row range. Rows 45 through 105 include both endpoints. The header and blank rows count toward row numbers. For JSON, the generated header occupies row 1. For delimited text, a quoted multiline record counts as one row.
4. Choose **Preview contacts**. Review invalid and duplicate counts, then download the CSV, save a list, or finish the campaign. Editing the selection requires a fresh preview. Consent, opt-outs and account limits still apply.

Source and output files are limited to 2 MB. The converter accepts up to 50,000 data rows and 256 source columns. Use text cells with country codes for phone numbers. Excel formulas must already have saved results. The direct campaign and list upload APIs still accept CSV, XLSX and JSON.

## How email sending works

- Each user saves their own SMTP settings. The password is encrypted (AES-256-GCM) with `ENCRYPTION_KEY`.
  Optionally you can set a platform-wide SMTP (`SMTP_*` in `.env`) as a fallback.
- Every email gets an unsubscribe link in the footer and `List-Unsubscribe` headers. Unsubscribed addresses
  are skipped in all later campaigns. **`PUBLIC_URL` must be reachable by recipients** (use your public API URL in production).
- Emails are queued and sent a few seconds apart. The HTML option is sanitized (no scripts, forms or images).

## API

Authenticated API requests need `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | `{email, password}` -> `{token}` |
| GET | `/api/dashboard` | connection state, usage in the last 24h, recent campaigns |
| POST | `/api/whatsapp/connect` | start a session, returns status + QR |
| POST | `/api/whatsapp/pair-code` | request a linking code with `{ phone }` including country code |
| GET | `/api/whatsapp/status` | poll every ~2s while `status === "qr"` |
| POST | `/api/whatsapp/disconnect` | log out and delete the saved session |
| POST/GET | `/api/whatsapp/campaigns` | create (multipart: `file`, `name`, `message`, `consentConfirmed`, `appendOptOut`) / list |
| GET | `/api/whatsapp/campaigns/:id` | progress + per-recipient status |
| POST | `/api/whatsapp/campaigns/:id/pause` `/resume` `/cancel` | control a campaign |
| GET/PUT | `/api/email/settings` | read / save SMTP settings (password is never returned) |
| POST | `/api/email/settings/test` | verify the login and send a test email to your account address |
| POST/GET | `/api/email/campaigns` | create (multipart: `file`, `name`, `subject`, `body`, `bodyFormat`, `consentConfirmed`) / list |
| GET | `/api/email/campaigns/:id` | progress + per-recipient status |
| POST | `/api/email/campaigns/:id/pause` `/resume` `/cancel` | control a campaign |
| GET/POST | `/unsubscribe/:token` | public unsubscribe page (GET shows a button, POST unsubscribes) |

## Safety behaviour built in

Both channels: contact files are validated and de-duplicated, users must confirm they have permission to
contact the list, there is a daily cap per account, campaigns pause after 3 failures in a row, and
opt-outs are honored.

| | WhatsApp | Email |
|---|---|---|
| Max contacts per upload | 100 | 500 |
| Daily cap per account | 100 | 500 |
| Gap between sends | 30-90 s random | 2-6 s random |
| Opt-out | incoming "STOP" reply | unsubscribe link |
| Other | number checked with `onWhatsApp()`, typing indicator | SMTP host must be public (blocks SSRF) |

Account and plan overrides take precedence over the defaults in `backend/.env`.

## Before you put this on the internet

- Set strong `JWT_SECRET` and `ENCRYPTION_KEY`, serve everything over https, and set `NODE_ENV=production`.
- WhatsApp session data is in MongoDB. Protect the database, backups and encryption key.
- Run one backend instance, or add sticky routing: each Baileys session must live in exactly one process.
- Email deliverability needs a real sending domain with SPF, DKIM and DMARC set up at your provider.
- Handle bounces and spam complaints (webhooks from SES/Brevo) before sending large volumes.
- Newer WhatsApp versions sometimes use `@lid` identifiers in incoming messages, so STOP matching by
  phone number may miss some replies. Test with real replies.
- Follow the [deployment and recovery checklist](docs/RELEASE.md).
