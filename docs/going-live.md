# Going live

What it takes to run Counterhand for a real shop. The formats follow Meta's documentation, but this path has not been walked with a real Meta account yet, so plan time for a test.

## 1. Supabase

1. Create a project in the region closest to the shop. [vercel.json](../vercel.json) runs the app in Singapore; set both to the same place.
2. In the authentication settings, switch off new sign-ups but keep the email provider on. Set the minimum password length to 10 and the site URL to the app's address. People join by invitation only.
3. In the database settings, enforce SSL and download the certificate.
4. Set `DATABASE_URL` to the connection string of the transaction pooler and `DATABASE_CA` to the content of the certificate. Without the certificate, the app does not encrypt the connection, and a database that enforces SSL refuses it.
5. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` from the API settings. The Supabase CLI hides part of the secret key unless you add `--reveal`.
6. `npm run db:migrate`

Supabase pauses projects on its free plan after about a week without use. A real shop needs a paid plan.

## 2. The app

Any host for Node works. On Vercel, the build command `npm run vercel-build` also applies migrations. Answers run after the webhook response for up to 60 seconds, so the plan must allow that.

| Variable | Value |
| --- | --- |
| `APP_URL` | The public address |
| `SECRETS_KEY` | `openssl rand -base64 32`. Encrypts the tokens that shops enter. Keep a copy: without it, every shop has to enter them again |
| `SIGN_UP_CODE` | A long random text. Whoever has it can open a shop. Change it to end old invitations |
| `SHOP_LIMIT` | How many shops may be opened, 50 unless you change it |

Shops pay for answers with their own Claude key, so their limit is the one they set there. A key in `ANTHROPIC_API_KEY` serves the demo and every shop without a key; `LIVE_RUNS_PER_DAY` caps it at 300 answers a day in total.

## 3. Open a shop

Send the owner `https://<your address>/open?code=<SIGN_UP_CODE>`. They enter the shop's name, currency and time zone, and choose a password. The email address is not confirmed, so give the link only to people you know.

The shop opens empty, and its inbox lists what is missing:

1. **Catalogue**: describe the shop, add products or import them from a CSV file, answer the common questions. The assistant knows nothing else.
2. **Connections, Claude**: a key from [platform.claude.com](https://platform.claude.com). Its organisation needs 30-day data retention, which the model requires. Set a spending limit there.
3. **Try the assistant** in the inbox. Nothing is sent to anybody.
4. **Connections, channels**: see below.
5. **Connections, team**: invite everyone else.

Tell customers in the privacy notice that Anthropic and Meta process their messages.

## 4. Connect Meta

The shop's own app at [developers.facebook.com](https://developers.facebook.com), of the type business.

1. Add the products WhatsApp, Instagram and Messenger, as needed.
2. In Counterhand, press Connect beside the channel. It shows a webhook address and a verify token. Enter both in the Meta app, and subscribe to `messages` for WhatsApp, `messages` and `comments` for Instagram, `messages` and `feed` for the page.
3. Copy the ids, the token and the app secret into Counterhand. For daily work, use the token of a system user for WhatsApp and a long-lived token for the page. The ones Meta shows first end within a day.
4. For follow-ups after 24 hours, submit a message template named `quiet_lead_followup` in English, with two variables. Its text must match `followUp` in [src/domain/follow-up.ts](../src/domain/follow-up.ts).
5. Ask for advanced access to the messaging and comment permissions. Until Meta has reviewed the app, only people with a role in it can be answered. WhatsApp's test number writes to up to five numbers you confirm.

### Let shops sign in with Facebook

With a Meta app of your own, owners press "Continue with Facebook" instead of copying tokens. They sign in to their own account and share their own number or page. Until this is set up, the button is not shown.

1. Create a business app with WhatsApp, Messenger, Instagram and Facebook Login for Business.
2. In the settings of Facebook Login for Business, switch on the OAuth logins for web and enter `https://<your address>/api/connect/done` as a valid redirect address.
3. Create two configurations there. One of the kind "WhatsApp Embedded Signup", with WhatsApp Cloud API as its only product and a token that never expires. One for pages, with the permissions to list and manage pages, to read and send messages on Messenger and Instagram, and to answer comments.
4. Set `META_APP_ID`, `META_APP_SECRET`, `META_WHATSAPP_CONFIG_ID`, `META_PAGE_CONFIG_ID` and a random `META_VERIFY_TOKEN` in the app.
5. Enter `https://<your address>/api/webhooks/meta` as the webhook, with that token and the fields from above. All shops that signed in share it.

Know before you start:

- Until Meta has approved the app for advanced access, only people with a role in it can sign in. The review needs a verified business.
- Meta allows 10 new WhatsApp accounts a week, and 200 after verification and review.
- To test, sign in for a business that does not own the app. Others report that Meta does not offer the app's own business in this window.
- A number that is used in the WhatsApp Business app on a phone cannot be connected this way yet.

### One Meta app for a single shop

Whoever runs Counterhand for one shop only can keep everything in the environment instead: `ANTHROPIC_API_KEY`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN` and `META_PAGE_ACCESS_TOKEN`, with `https://<your address>/api/webhooks/meta` as the webhook. This opens the shop and prints a link where the first admin chooses a password:

```sh
npm run connect -- --shop "Tidewater Bikes" --name "Mara Lindqvist" --email mara@example.com \
  --currency AUD --time-zone Australia/Perth \
  --whatsapp <phone number id> --instagram <account id> --page <page id>
```

## 5. The schedule

Follow-ups, and chats that a crashed request left behind, need a call every few minutes. **Without it, no follow-ups are sent.** Set `AUTOMATION_TOKEN` in the app, then choose one of two ways.

### Supabase

Switch on the extensions `pg_cron` and `pg_net`, then run this once in the SQL editor:

```sql
select vault.create_secret('<AUTOMATION_TOKEN>', 'automation_token');
select cron.schedule('counterhand-due', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<your address>/api/automation/due',
    headers := jsonb_build_object('authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'automation_token')),
    timeout_milliseconds := 60000
  )
$$);
```

### n8n

`compose.yaml` runs n8n with the three workflows inside:

```sh
N8N_WEBHOOK_TOKEN=... AUTOMATION_TOKEN=... COUNTERHAND_URL=https://<your address> \
TEAM_CHAT_WEBHOOK_URL=https://hooks.slack.com/... docker compose up --build n8n
```

Set the same two tokens in the app, and `N8N_WEBHOOK_URL` to `https://<your n8n>/webhook/counterhand`.

With n8n Cloud, import the files in [n8n/workflows](../n8n/workflows), create the two header credentials, and replace the `$env` addresses, which the cloud version does not offer.

| Workflow | When | Does |
| --- | --- | --- |
| Tell the team | A person is needed, a lead is qualified or won, a visit is booked, an order drafted | Posts one line to the team chat |
| Send due follow-ups | Every 5 minutes | Asks the app to send follow-ups and pick up stalled chats |
| Morning numbers | 8:30, Tuesday to Saturday | Posts the numbers of the last 14 days |

## Change more than the catalogue

| What | Where |
| --- | --- |
| Posts whose comments are answered | `posts` in the database. A comment on any other post is ignored |
| Tone and rules of the assistant | [src/agent/prompt.ts](../src/agent/prompt.ts) |
| Follow-up texts and timing | [src/domain/follow-up.ts](../src/domain/follow-up.ts) |
| Currencies | [src/domain/money.ts](../src/domain/money.ts), and how prices are read in [src/domain/reply-check.ts](../src/domain/reply-check.ts) |

## Keep an eye on

- `run.failed` and `message.failed` in the logs, one JSON object per line.
- Connections: webhooks with an error, and news that was not delivered.
- Meta's quality rating of the number. Too many ignored follow-ups lower it, which is why there are two at most.
