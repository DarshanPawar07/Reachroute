# Reachroute launch and search checklist

## Before you accept payments

- [ ] Check the Vercel team plan. If it is still Hobby, move the commercial site to a qualifying plan or another suitable host. [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines)
- [ ] [Render Free](https://render.com/docs/free) can sleep after 15 minutes without incoming traffic. A sleeping process cannot run a scheduled campaign on time. Use always-on hosting before promising scheduled delivery. Verify durable storage for session data and attachments across restarts.
- [ ] QR-based bulk sending is against [WhatsApp’s terms](https://www.whatsapp.com/legal/terms-of-service). Numbers can be banned even with consent. Review whether to launch this workflow. Record consent, exclude people who decline and honour STOP. Consider migration to WhatsApp Business Platform before scaling.
- [ ] Confirm actual operator details, retention periods, refund policy and legal acceptance with your adviser. The policy version changed, so check the new acceptance prompt for existing accounts. Back up MongoDB before plan migration. Check Admin → Plans after deployment for any manual overrides.

## Deploy

1. Keep the existing DNS setup. Vercel serves www.reachroute.online and the root redirects there. Render serves api.reachroute.online. Keep reachroute.vercel.app attached for redirects. Use frontend as the Vercel root, npm run build and dist. [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json)
2. Set Vercel production VITE_SITE_URL=https://www.reachroute.online and VITE_API_URL=https://api.reachroute.online. Set VITE_CONTACT_EMAIL to a monitored address. Match VITE_LEGAL_NAME, VITE_LEGAL_CONTACT_EMAIL, VITE_REFUND_WINDOW_DAYS, VITE_RETENTION_DAYS and VITE_AUDIT_RETENTION_DAYS to Render LEGAL_OPERATOR_NAME, LEGAL_CONTACT_EMAIL, REFUND_WINDOW_DAYS, RETENTION_DAYS and AUDIT_RETENTION_DAYS. Defaults for the last three are 7, 90 and 365 days. Redeploy after changes. Keep secrets out of VITE variables.
3. In Render set PUBLIC_URL=https://api.reachroute.online, APP_URL=https://www.reachroute.online and include https://www.reachroute.online in CORS_ORIGIN. Keep the Google callback https://api.reachroute.online/api/auth/oauth/google/callback. Set BULK_EMAIL_ENABLED=false. Preserve transactional login and recovery settings. Set UPI_ID and UPI_PAYEE_NAME. Confirm the static frontend/public/upi-qr.png payee matches before accepting money. Remove obsolete gateway credentials. Deploy frontend then backend with campaigns paused.
4. Confirm Free 50 messages total, Pro ₹399/month or ₹3,990/year with 3,000/month and 200/day, Premium ₹899/month or ₹8,990/year with 10,000/month and 500/day. Keep the public plan file in sync with future admin changes.

## Verification checklist

- [ ] From frontend with dependencies installed in frontend and qa, set CHROME_PATH to Chrome and run npm run build. Run node qa/seo.mjs and repeat for public, mobile, import, smoke and v2. Run backend tests only against a disposable test database.
- [ ] Run curl.exe -I "https://reachroute.vercel.app/pricing?source=test" and repeat for reachroute.online. Expect 301/308 to www with path and query preserved. Check /pricing and all sitemap links return 200. A made-up path such as /missing-check-412 must return HTTP 404. Check api.reachroute.online/legal/privacy redirects to the matching main site page.
- [ ] View source on a guide with JavaScript off. Check readable text, one H1, canonical, description, social preview and JSON-LD. Use [Rich Results Test](https://search.google.com/test/rich-results) and [Schema validator](https://validator.schema.org/). No review data is supplied. Rich results are not guaranteed.
- [ ] Check /login, /register, /dashboard, /billing, /admin and unfinished channel pages for noindex in source. Keep these crawlable for [Google to see noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing). Verify protected routes still require authentication.
- [ ] On Android, iPhone and desktop check navigation, both tools, CSV download, Start free, signup, Google login, consent, password recovery, QR and phone pairing, Excel range, campaign preview, reports and STOP suppression. Use staging fixtures. Keep real campaigns paused.
- [ ] Check monthly and annual UPI requests, duplicate UTR rejection, approval, rejection, plan limits and invoice in staging. Verify [PageSpeed Insights](https://pagespeed.web.dev/) on home and a guide before and after release.

## Get discovered

1. Open [Search Console](https://search.google.com/search-console). Add a Domain property for reachroute.online without https or www. Copy Google's verification TXT value into Hostinger DNS / Nameservers, type TXT, name @. Add a separate record, leaving existing records intact. Verify and retain it. [Ownership guide](https://support.google.com/webmasters/answer/9008080?hl=en)
2. Submit https://www.reachroute.online/sitemap.xml in Sitemaps. Inspect home, pricing, the three guides and both tools. Run live tests and request indexing once for important pages. Check the selected canonical after crawling.
3. Sign into [Bing Webmaster Tools](https://www.bing.com/webmasters/), [import the verified site](https://blogs.bing.com/webmaster/2019/9/Import-sites-from-Search-Console-to-Bing-Webmaster-Tools/) and confirm the [sitemap](https://www.bing.com/webmasters/help/sitemaps-3b5cf6ed) is present. Submit it if missing. Inspect the same URLs.

## Validate demand and signups

Start with “fee reminder message to parents”, “class timetable change message to parents” and “send WhatsApp messages from Excel”. Treat all three as hypotheses. Check Google and Bing suggestions, read the top results and record whether users want copyable examples, a spreadsheet workflow or software. Compare Indian variants in [Google Trends](https://trends.google.com/) and Keyword Planner with India selected. Low volume can mean insufficient data. Ask five coaching administrators what they searched for last time and which result helped.

Track landing page, search impressions, clicks, Start free clicks and completed registrations separately by week with consent-aware analytics. Never send names, numbers, CSV content or reminder text to analytics. Search Console alone cannot count signups. Prioritise queries that bring qualified signups. Test event invitations, broadcast list limits and coaching workflows next. Verify current limits directly before comparing the app, Business Platform and QR tools. Avoid city copies and broad keywords until there is evidence.

- List Reachroute in relevant Indian small-business and education software directories that allow this product. Use accurate prices, limitations and one canonical URL.
- Write a build story showing a fictional spreadsheet, common mistakes and lessons about consent. Link to the free cleaner.
- Add the live URL and guide links to your portfolio and public GitHub README after checking for secrets.
- Ask coaching classes you already have permission to contact for feedback on one template. Respect refusals. Avoid paid links and fabricated reviews.

## Weekly search review

Filter Performance by India, page, query and device. Compare 28 days to the preceding period in Google and Bing. Log one change at a time.

- Not indexed — inspect status, canonical and crawlability. Improve the answer and link from relevant pages.
- No impressions after two months indexed — check demand again and change the target phrase on the same page.
- Impressions but few clicks — rewrite the title and description around the example or outcome.
- Average position 8–20 — improve that page with an example, clearer steps, troubleshooting and relevant internal links.
- Clicks but few signups — test the mobile form, API wake time and the path from the tool to registration.
