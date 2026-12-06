# Connecting a real WhatsApp number (Meta Cloud API)

This walks one clinic from the mock provider to a live Meta number. Project values used below:

| Item | Value |
|---|---|
| Webhook callback URL | `https://phlsdrnhlecbjdmyjajh.supabase.co/functions/v1/whatsapp-webhook` |
| Verify token | the `WHATSAPP_VERIFY_TOKEN` line in `supabase/cloud-secrets.local` (gitignored, already set as a function secret) |
| App secret | **not set yet** (`WHATSAPP_APP_SECRET` is empty, so the webhook currently answers 503 to every POST) |

Which clinic to use: keep **Nile Medical Clinic** on the mock provider so the demo and simulator keep
working. Use **Cairo Dental Center** (`owner@otherclinic.local`) for the live test, or create a new
clinic with `create_clinic`.

## 1. Meta app

1. <https://developers.facebook.com/apps> → **Create app** → use case *Other* → type **Business** → pick (or create) a Business portfolio.
2. In the app dashboard add the **WhatsApp** product.
3. **WhatsApp → API Setup** shows:
   - a free **test phone number** with its **Phone number ID**,
   - the **WhatsApp Business Account ID** (WABA ID),
   - a temporary access token (expires in 24 h; fine for the first test),
   - **To**: add up to 5 recipient numbers. Add your own WhatsApp number here and confirm the code Meta sends, otherwise the test number cannot message you.

## 2. App secret → Supabase function secret

**App settings → Basic → App secret → Show.** Then in your terminal (not in chat):

```bash
supabase secrets set WHATSAPP_APP_SECRET=<paste the app secret>
```

Edge functions read secrets on each invocation; no redeploy needed. Optionally record it in
`supabase/cloud-secrets.local` next to the other values. Every webhook POST is HMAC-verified with this
secret; a wrong value makes the webhook answer 401 and Meta will show delivery failures.

## 3. Webhook

**WhatsApp → Configuration → Webhook → Edit**:

- Callback URL: the webhook URL from the table above.
- Verify token: the `WHATSAPP_VERIFY_TOKEN` value.
- Click **Verify and save**. Meta sends a GET; the function answers with the challenge.
- Under **Webhook fields** click **Manage** and subscribe to **messages**. That one field carries inbound messages *and* delivery/read statuses.

### 3a. Make sure *your* app is subscribed to the WhatsApp Business Account

Configuring the callback URL is not enough: Meta only forwards events to apps that are subscribed to
the WABA. Using the **Check test webhooks** panel on the API Setup page silently subscribes Meta's own
"WA DevX Webhook Events 1P App" instead, so payloads show up in the browser and never reach your URL.
Check and fix with the clinic's access token (replace `<WABA_ID>` and `<TOKEN>`):

```bash
curl -s -H "Authorization: Bearer <TOKEN>" https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps
```

```bash
curl -s -X POST -H "Authorization: Bearer <TOKEN>" https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps
```

The token identifies your app, so the POST subscribes that app. Expected: `{"success":true}` and your
app listed afterwards.

### 3b. App secret ≠ access token

The App Secret (App settings → Basic) is 32 hex characters. Access tokens start with `EAA`. Setting
a token as `WHATSAPP_APP_SECRET` makes every webhook POST fail with 401 "invalid signature".

## 4. Durable access token (before going past the 24-hour test token)

Business settings (<https://business.facebook.com/settings>) → **Users → System users** → Add
(role Admin) → **Add assets**: the WhatsApp account, full control → **Generate new token**: pick the
app, expiry *Never*, permissions `whatsapp_business_messaging` and `whatsapp_business_management`.
Copy it once; it is pasted into the app in the next step and stored server-side only.

## 5. Configure the clinic in the app

Log in as the clinic owner, then **Settings → Reminders**: turn **Enable WhatsApp reminders off** for
now. The seeded patients have fake numbers; the minute-by-minute scheduler would otherwise try to
send to them and the jobs would die with Meta errors.

**Settings → WhatsApp**:

| Field | Value |
|---|---|
| Provider | WhatsApp Cloud API |
| Display phone number | the test number as shown by Meta (`+1 555 …`) |
| Phone Number ID | from API Setup (this is how inbound webhooks are routed to the clinic) |
| WhatsApp Business Account ID | from API Setup |
| Reminder template name / language | leave empty for the first test (see §7) |
| Enable sending | on |

Save, then paste the access token in the second card and save it. The card shows "Access token saved"
with the last 4 characters.

## 6. First live test

1. From your phone, send any text (`hi`) to the test number. Within a few seconds the message appears
   in **WhatsApp → Inbox** as an escalated conversation (unknown number) and you receive the
   "your number isn't registered yet" reply. This proves: signature verification, clinic routing,
   inbound persistence, outbound send.
2. **Patients → Add**: your name, your WhatsApp number in E.164 (`+20…`).
3. **Appointments → New**: book yourself a slot tomorrow.
4. Open that appointment → **Send reminder now**. You receive the reminder text.
5. Reply `1` → appointment becomes confirmed; reply `3` → numbered list of free slots → reply a number → `نعم` / `yes`.
6. **WhatsApp → Inbox** shows the thread with `sent → delivered → read` statuses coming from Meta's status callbacks.

Because you wrote to the number first, the 24-hour customer-service window is open and plain-text
reminders are allowed. Reminders sent *outside* that window (the normal case for the scheduler) need §7.

## 7. Reminder template (required for scheduled reminders)

WhatsApp Manager → **Message templates → Create template**: category *Utility*, name
`appointment_reminder`, language Arabic (and/or English). Body, matching the in-app wording:

```
مرحبًا {{1}} 👋
تذكير بموعدك مع {{2}}
📅 {{3}}

للتأكيد اكتب 1
للإلغاء اكتب 2
لتغيير الموعد اكتب 3
```

Variables are filled by the worker in this order: patient name, doctor name, date and time. Meta
approval usually takes minutes to a few hours. Once **Approved**, enter the name and language code
(`ar`, or `en_US`) in **Settings → WhatsApp**, then re-enable reminders in **Settings → Reminders**.
The patient's replies and all follow-up messages are plain text, which is allowed because the
patient's reply reopens the 24-hour window.

## 8. Going to production with the clinic's own number

- Add the clinic's real number in **WhatsApp → API Setup → Add phone number** (needs a number that is
  not registered on the consumer WhatsApp app, SMS/voice verification, and a verified business).
- Enter its new **Phone Number ID** in Settings → WhatsApp; the WABA ID and token stay the same.
- Meta starts the number in a 250-conversations/day tier that grows automatically with volume and quality.
- Complete **Business verification** in Business settings to lift the 5-recipient test restriction.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Meta "Verify and save" fails | verify token mismatch, or the function is not deployed (`supabase functions deploy`) |
| Webhook POSTs return 503 | `WHATSAPP_APP_SECRET` not set |
| Webhook POSTs return 401 | wrong value in `WHATSAPP_APP_SECRET` (an access token instead of the App Secret, or the secret of another Meta app) |
| Meta shows the message in "Check test webhooks" but your URL is never called | your app is not subscribed to the WABA (§3a) |
| Message arrives but nothing in Inbox | `Phone Number ID` in Settings → WhatsApp does not match the number that received it |
| Outbound job `dead` with `cloud_api 401` | token expired (24-hour test token) or revoked → paste a new one |
| `cloud_api 400 … (#131030)` | recipient not in the test number's allowed list |
| `cloud_api 400 … (#131047)` | plain text sent outside the 24-hour window → configure the template (§7) |
| Nothing goes out at all | `platform_settings.worker_secret` must equal the `WORKER_SECRET` function secret; check `select * from cron.job_run_details order by start_time desc limit 5` |
