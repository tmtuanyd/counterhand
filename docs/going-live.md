# Going live

What it takes to run Counterhand for a real shop. The formats follow Meta's documentation, but this path has not been walked with a real Meta account yet, so plan time for a test.

## 1. Supabase

1. Create a project in the region closest to the shop. [vercel.json](../vercel.json) runs the app in Singapore; set both to the same place.
2. In the authentication settings, switch off new sign-ups but keep the email provider on. Set the minimum password length to 10 and the site URL to the app's address. People join by invitation only.
3. In the database settings, enforce SSL and download the certificate.
4. Set `DATABASE_URL` to the connection string of the transaction pooler and `DATABASE_CA` to the content of the certificate. Without the certificate, the app does not encrypt the connection, and a database that enforces SSL refuses it.
5. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` from the API settings.
6. `npm run db:migrate`

Supabase pauses projects on its free plan after about a week without use. A real shop needs a paid plan.

## 2. The app

Any host for Node works. On Vercel, the build command `npm run vercel-build` also applies migrations. Answers run after the webhook response for up to 60 seconds, so the plan must allow that.

Set `APP_URL` to the public address and `ANTHROPIC_API_KEY` to a key of an organisation with 30-day data retention, which the model requires. `LIVE_RUNS_PER_DAY` caps the assistant at 300 answers a day; after that, chats go to the team. Tell customers in the privacy notice that Anthropic and Meta process their messages.

## 3. Meta

1. Create a business app with the WhatsApp, Instagram and Messenger products, and connect the number, the account and the page.
2. Choose a random `META_VERIFY_TOKEN`. Set it and `META_APP_SECRET` in the app first.
3. Enter `https://<your address>/api/webhooks/meta` as the webhook, with that token. Subscribe to `messages` for WhatsApp, `messages` and `comments` for Instagram, `messages` and `feed` for the page.
4. Create long-lived tokens: `WHATSAPP_ACCESS_TOKEN` from a system user, `META_PAGE_ACCESS_TOKEN` for the page.
5. Submit a message template named `quiet_lead_followup` in English, with two variables. Its text must match `followUp` in [src/domain/follow-up.ts](../src/domain/follow-up.ts).
6. Ask for advanced access to the messaging and comment permissions. Until Meta has reviewed the app, only people with a role in it can be answered.

## 4. Open the shop

```sh
npm run connect -- --shop "Tidewater Bikes" --name "Mara Lindqvist" --email mara@example.com \
  --currency AUD --time-zone Australia/Perth \
  --whatsapp <phone number id> --instagram <account id> --page <page id>
```

It prints a link where the first admin chooses a password. The channels can be left out and follow later. Everyone else is invited under Connections.

The shop opens empty. Under Catalogue, the admin describes it and adds products and answers. The assistant knows nothing else.

## 5. n8n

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

**Without the schedule, no follow-ups are sent.**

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
