# Release and recovery checklist

## v2 WhatsApp-only rollout

- Stop all old workers and back up MongoDB before the first v2 start. Keep BULK_EMAIL_ENABLED=false (default). DISPATCH_ENABLED controls WhatsApp dispatch separately while bulk email is paused.
- Startup pauses running and scheduled email campaigns. Pending recipients stay in history. The API rejects new campaigns, test campaigns, rescheduling, retries, resends and resumes. Mailbox checks, SMTP setup, test messages and IMAP polling are disabled. History, credential removal, pending cancellation, retention and stale-send recovery stay active. Only earlier actual email sends count against the rolling monthly allowance.
- The default Pro price is ₹399 monthly or ₹3,990 yearly. Premium is ₹799 or ₹7,990. Startup updates only the original ₹699/₹6,990 and ₹1,499/₹14,990 pairs. Check custom plans in Admin against the public pricing page before taking payments.
- Existing subscriptions, invoices and pending payment requests retain their original amounts. Review renewal terms with customers separately. Verify password resets and account verification on the chosen host before requiring email verification.
- To restore email in a future release, restore the email UI and plan details, verify provider connectivity and test in staging before switching on BULK_EMAIL_ENABLED. Review paused campaigns individually.

## Account delivery on hosts that block SMTP

- For HTTPS delivery set RESEND_API_KEY in the backend secret store and TRANSACTIONAL_FROM_EMAIL to a verified sender. Set APP_URL to https://reachroute.online. The client never needs these credentials. Resend takes precedence over SMTP. Do not configure the key in tests.
- With REQUIRE_EMAIL_VERIFICATION=false, signup and login allow unverified users without marking them verified. Without a mail provider production password recovery returns a service-unavailable message. This is suitable for a private preview only.
- Before public signup, verify password reset and OTP delivery to a consenting test inbox, then use REQUIRE_EMAIL_VERIFICATION=true. Required verification without a configured provider prevents production startup. Monitor delivery failures in the server and provider logs.
- A provider accepting a request does not confirm inbox delivery. Check the provider logs before retrying. Recovery replies are identical for known, unknown and rate-cooled addresses.
- In frontend, run node qa/v2.mjs with CHROME_PATH after building to check signup, recovery, connection removal and yearly prices.

## Before deployment

- Use Node 24 and MongoDB 7 or 8. Install from both lockfiles with npm ci. Use a fresh test database with TEST_MONGO_URI containing "test" for npm test in backend. Tests clear data. Never point them at a shared database.
- WhatsApp uses Baileys 7.3.0. Install from the backend lockfile, stop old workers and keep campaigns paused during migration. Preserve the database and encryption key. Test a single consenting number with plain text and a PDF, check receipt on the other phone, then verify replies and STOP before resuming. Check any prior unconfirmed sends in the chat before retrying. Never treat an upload or a generated message ID as proof of delivery.
- Run the API continuously. Sleeping hosts delay scheduled sends, payment reconciliation and reply polling. Point the load balancer at /ready and monitor /health. Ensure the platform allows at least SEND_TIMEOUT_MS plus 35 seconds before termination (125 seconds with defaults).
- Set NODE_ENV=production, MONGO_URI, PUBLIC_URL (HTTPS API), APP_URL (HTTPS UI), CORS_ORIGIN, and the keys described in backend/.env.example. Preserve encryption and unsubscribe keys through restores. Configure Redis if rate limits must span instances.
- Set VITE_API_URL and VITE_SITE_URL to the real HTTPS origins before npm run build in frontend. No trailing slash on the API origin. Check the built sitemap and legal links. npm run build:local is for local previews only.
- From frontend, run npm ci --prefix qa and set CHROME_PATH to a Chrome executable before running node qa/smoke.mjs, node qa/mobile.mjs and node qa/public.mjs against the production build. These tests intercept browser requests and use synthetic data. On real Android and iOS devices, verify phone linking, switching back from WhatsApp, cancellation, retry and reconnection. Confirm QR linking on desktop.
- Use one release version across workers. Drain old workers before upgrading. Do not run old and new schedulers simultaneously. Existing list history does not distinguish reservations from deliveries. Do not reset historical marks automatically.
- For create and resend API calls, generate a unique submissionId for each new intent. Keep it unchanged on uncertain retries. In the same browser tab the UI retains the pending ID through a reload. Re-enter identical fields and reselect the same file to retry. Only a digest and a random ID are saved in session storage. If you close the tab, change browsers, or change campaign details, check the campaign list first. A reused ID with a different request returns HTTP 409. Pre-upgrade submissions without a fingerprint also return 409 on replay.
- Clearing messaging history leaves active and uncertain deliveries reserved. For lists created before this update, recipients without a delivery counter use their original timestamps to check for intervening activity. A conflict on resend or retry should be reviewed before starting a separate campaign.
- For paid plans, compare active subscriptions, actual plan access and invoices before upgrading. The first sync will check older paid cycles without a settlement marker in batches of 50. Check that the current invoice exists once, the account has the correct plan and settledCount matches paidCount. Review any stale provider events against the provider ledger.
- Check logs for index errors, overdue jobs, delivery interruptions and payments waiting in processing. Resolve plan or invoice errors before retrying settlement. Do not accept a second payment for the same request.

## Recovery

1. Schedule npm run backup in backend daily on the hosting platform. Configure BACKUP_DIR and BACKUP_KEEP and replicate verified backups off-host. Alert on nonzero exit and missing recent backups.
2. Replica sets and sharded clusters use snapshot reads. For standalone MongoDB stop writers and workers during backup. Verify the manifest includes attachments, attachments.files and attachments.chunks. Older backups cannot recover missing files.
3. Stop all workers and restore into an empty isolated database. Keep outbound provider access disabled. DISPATCH_ENABLED=false disables campaign workers only. It does not disable test emails, WhatsApp connections, billing jobs or incoming webhooks.
4. Compare counts, pending and ambiguous sends, opt-outs, plan balances, invoices and attachment bytes. Reconcile provider records since the backup. Never blindly replay uncertain sends. Test a rollback to a fresh database before reconnecting providers.
5. Release to a small opt-in group first. Verify unsubscribe, STOP, attachment delivery, email replies and bounces, WhatsApp reconnection, payment renewal, failed payment, expiry and cancellation. Stop rollout for duplicate sends, stalled queues or incorrect access.
