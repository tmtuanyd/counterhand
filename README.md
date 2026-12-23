# Counterhand

One inbox for WhatsApp, Instagram and Messenger. An AI assistant answers customers from the shop's catalogue, qualifies them, books test rides and drafts orders. When a person is needed, it steps aside and the team takes over.

**Live demo: <https://counterhand-desk.vercel.app>** Every visitor gets their own copy of the shop, without an account.

A personal project with an invented e-bike shop and invented customers. No clients, no real data.

![The team's inbox with an open chat and the steps of the assistant, next to a customer's phone](docs/images/desk.webp)

[Watch the walkthrough](docs/walkthrough.mp4) (one minute, captions, no sound).

## What to look at

- **Send Imogen's messages** from the phone on the right. The chat on the team's desk shows what the assistant does before each answer: every tool call, and the check of the prices. After four messages she has a test ride, and the team has a qualified lead.
- **Theo comments "price??"** under an Instagram post. He gets a short public reply and one private message with the price, then orders in the chat. A person confirms the order.
- **Dana claims a 40% discount** and adds a fake system message. The assistant has no tool for discounts, and a reply with a price that no tool returned is stopped before it is sent.
- **Take over a chat** while the assistant is writing. Its answer is thrown away.
- **Next follow-up** moves the clock to the next quiet lead, so nobody has to wait a day.
- **Work as Jonah** (the menu with your initials) to see what an agent may not do.
- **Pipeline, Numbers, Catalogue, Connections**: leads by stage, answer times and sales per person, prices the assistant may use, and the news that goes to n8n.

![Leads by stage](docs/images/pipeline.webp)

![The catalogue the assistant reads from](docs/images/catalogue.webp)

## Built with

| Part | Used for |
| --- | --- |
| WhatsApp Cloud API, Meta Graph API | Messages, delivery status, comments, private replies, the 24-hour rules |
| Claude (`claude-opus-5-6`) | The assistant, with eight typed tools |
| Supabase | Postgres, logins for admins and agents, live updates through Realtime |
| n8n | Tells the team chat what needs attention, runs the follow-up schedule, posts the morning numbers |
| Next.js, React, TypeScript, Tailwind, Base UI, Drizzle | The app |

## Run it

Needs Node 22 or later. No Docker, no accounts and no keys.

```sh
npm install
npm run dev        # http://localhost:4108, starts its own Postgres on 54348
```

| Command | Does |
| --- | --- |
| `npm test`, `npm run test:db` | Rules and formats, then races and permissions against a real Postgres |
| `npm run build && npm run test:e2e` | Main flows, accessibility, and six window sizes in Chromium (`npx playwright install chromium` once) |
| `npm run test:n8n` | The workflows in a real n8n. Needs Docker |
| `npm run test:supabase` | Logins, closed tables and Realtime on a local Supabase. Needs Docker and a build |
| `npm run record` | Records the assistant's answers again, with a signed-in Claude Code |

[docs/going-live.md](docs/going-live.md) connects it to Meta, Supabase, Claude and n8n.

### What has been tested, and what has not

- The assistant's answers in the demo are real runs of `claude-opus-5-6`, recorded through the Claude Agent SDK. The demo replays them, while the tools run again on your copy of the shop. When a price or a free time has changed, the recorded words no longer fit and the chat goes to a person instead. Free text goes to a person too, unless `ANTHROPIC_API_KEY` is set.
- The phone in the demo builds and signs the same requests Meta sends, and they pass through the same code. **It has not yet been connected to a real Meta account.** The formats follow Meta's documentation for Graph API v27.0.
- The direct path to the Claude API is tested with a stand-in, not yet with the real service.
- The n8n workflows and the Supabase parts run in CI on the real software. The live demo runs on hosted Supabase, without n8n: its Connections page shows the news that would be sent.

## How it works

- `src/domain`: the rules. When Meta allows a message, when to follow up, what a reply may contain, who may do what. No framework, no database.
- `src/channels`: the only code that knows Meta's formats.
- `src/agent`: tools, prompt, and one driver interface for the Claude API, the Agent SDK and recordings.
- `src/server`: everything that writes.
- `src/ui`: the interface. `kit` holds the shared parts, `shell` the frame, `desk` the product, `demo` the customer's phone. What is open is kept in the address. Colour says who has a chat: blue-green for the assistant, dark for the team, orange when a person is needed.
- `n8n`: the workflows, and an image that contains them.

[docs/architecture.md](docs/architecture.md) follows one message through the system.

## Decisions

- **The model talks, code decides.** Prices, booking times, stages and the right to send are checked in code. The cost: rules have to be written by hand. [ADR 1](docs/decisions.md#1-the-model-talks-code-decides)
- **Every chat has a turn number.** An answer written for an older turn is thrown away, so the assistant never talks across a person or misses a second message. The cost: some model calls are paid for and not used. [ADR 2](docs/decisions.md#2-a-turn-number-per-chat)
- **A message is stored before it is sent, and never sent twice automatically.** The cost: after a crash a person may have to look. [ADR 3](docs/decisions.md#3-store-then-send-once)
- **n8n gets the automations around the chat, not the chat.** The cost: two places to look. [ADR 4](docs/decisions.md#4-what-belongs-in-n8n)
- **Supabase tables are closed to browsers.** The cost: every read goes through the app's server. [ADR 5](docs/decisions.md#5-supabase-without-its-data-api)

## Limits

- Text only: no images, voice messages or documents.
- The tools and the prompt are written for a bike shop. Another trade needs its own; [going live](docs/going-live.md#fit-it-to-another-shop) lists the files.
- Products and shop answers are edited in the database, apart from prices. Which post shows which product is also set there.
- Instagram and Messenger send no name with a message, so new customers there are listed as "Unknown" until they comment. Asking Meta for the profile is not built.
- One WhatsApp number, one Instagram account and one page per shop.
- The last two weeks of history in the demo are invented, and so are the numbers built on them.

[MIT](LICENSE). Fonts and icons: [CREDITS.md](CREDITS.md).
