# Architecture

## The parts

```mermaid
flowchart LR
  subgraph Meta
    WA[WhatsApp]
    IG[Instagram]
    FB[Messenger]
  end
  Phone["Phone in the demo"]
  subgraph App["Counterhand (Next.js)"]
    Hook[Webhook]
    Assistant
    Desk
  end
  DB[("Supabase Postgres")]
  Claude
  N8N[n8n]
  Chat["Team chat"]
  Browser["Team's browser"]

  WA & IG & FB -->|signed webhook| Hook
  Phone -->|same webhook, own signature| Hook
  Hook --> DB
  Hook -.->|after the answer| Assistant
  Assistant <-->|tools| Claude
  Assistant --> DB
  Assistant -->|Graph API| Meta
  Browser <--> Desk
  Desk --> DB
  DB -.->|"changed" through Realtime| Browser
  App -->|news| N8N
  N8N -->|every 5 minutes| App
  N8N --> Chat
```

## One message, from phone to answer

```mermaid
sequenceDiagram
  participant M as Meta
  participant H as Webhook
  participant D as Database
  participant A as Assistant
  participant C as Claude
  M->>H: POST with X-Hub-Signature-256
  H->>H: check the signature over the raw body
  H->>D: store the event
  H-->>M: 200, well within the 5 seconds Meta allows
  H->>D: apply events in order, one worker per shop
  Note over D: message stored once, turn + 1
  A->>D: take the chat's lease
  loop until a reply passes or the chat is handed over
    A->>C: chat so far, tools
    C-->>A: tool call
    A->>D: run it, store the step
  end
  A->>A: check prices and percentages in the reply
  A->>D: lock the chat: same turn? still the assistant's? allowed by Meta?
  A->>D: store the message as queued
  A->>M: send
  A->>D: store Meta's id
```

When the customer writes again before the answer is out, the turn has moved on. The finished answer is dropped, and a new one covers both messages. The same check stops the assistant when a person has taken over.

## Who has a chat

```mermaid
stateDiagram-v2
  [*] --> ai: first message
  [*] --> waiting: assistant switched off
  ai --> waiting: hand_over, an error, or no model
  ai --> person: somebody writes or takes over
  waiting --> person: somebody writes or takes over
  person --> ai: given back
  waiting --> ai: given back
```

A Postgres row lock guards every change of hands. Agents can work on free chats and their own, admins on all of them.

## What survives a crash

| What stops | What happens |
| --- | --- |
| The process, after storing a webhook | The event is still pending. The next webhook or the schedule picks it up |
| The process, during an answer | The lease ends after a minute, and the schedule starts a new answer |
| The process, between storing and sending | The message stays `queued` and visible. It is not sent again, because nobody knows whether Meta has it |
| Claude, or it takes over 45 seconds | The customer gets a short message, and the chat goes to the team with the reason |
| Meta refuses or does not answer | The message shows "Not sent" with Meta's reason |
| n8n | News waits in the database and is tried again, up to eight times |
| Meta delivers twice | Unique ids: the second one changes nothing |
| An event that always fails | After three attempts it is put aside with its error, and the ones behind it go on |

## Data

One Postgres schema, in [src/server/db/schema.ts](../src/server/db/schema.ts). Every row belongs to a workspace, which is one shop. Each demo visitor who presses "Open the demo" gets a workspace of their own, deleted after a day. Opening the page alone writes nothing, so robots cannot fill the demo.

The app is the only client of the database. On Supabase, row level security without policies closes every table to the public API key, and a trigger tells open browsers through Realtime that a shop changed. The message holds a number and nothing else; the browser then asks the server, which checks who is asking. Where Realtime is missing, the browser asks every few seconds.

## Security

- Webhooks: HMAC over the raw body, compared in constant time. A shop with its own Meta app has its own address and secret. Shops that signed in with Facebook share the common one.
- Signing in with Facebook: the answer counts only with the random value this person's browser was given, for the same shop, within 15 minutes, and only for a token made for this app.
- Tokens and keys of shops: encrypted before they are stored, bound to their shop, and never sent to a browser.
- Trying the assistant: a test chat runs the same code, but nothing leaves the app, no order can be confirmed, and no number counts it.
- The key of the demo's phone is in this repository, so it only counts for simulated accounts.
- Prompt injection: customers' texts reach the model as JSON data. More important, no tool can give a discount, refund money or close a sale, so talking the model into one has no effect. Replies with prices that no tool returned are refused.
- Logins: Supabase Auth, in cookies that scripts cannot read. Roles are read from the database on every request.
- Browser: a content security policy with a nonce per request, and writes only from the same origin.
- Logs hold ids and timings, never message texts, names or numbers.
- Limits on demo shops per address and in total, and on model runs per shop and per day.
