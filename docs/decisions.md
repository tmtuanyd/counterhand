# Decisions

## 1. The model talks, code decides

A customer can write anything, including instructions. A wrong price in a chat is a promise.

The model chooses words and tools. Code checks everything with consequences: prices and percentages in a reply must come from a tool result in this chat or be the customer's saved budget, a booking must be a free time, stages only move forward, and only a person can win a lead. There is no tool for discounts or refunds.

*Instead of:* rules in the prompt only. They work most of the time, and nobody can test "most of the time".

*Cost:* rules are written by hand, and a harmless reply is sometimes refused. The model then reads why and tries again.

## 2. A turn number per chat

An answer takes seconds. In that time the customer can write again, or a person can take over.

Each customer message and each change of hands adds one to the chat's `turn`. A reply carries the turn it was written for, and the send step compares both under a row lock.

*Instead of:* cancelling the running request. It can finish between the check and the cancel, and on serverless hosting it may run in another process.

*Cost:* answers that are thrown away were still paid for.

## 3. Store, then send, once

A network error after a request leaves two possibilities: the customer has the message, or not.

The message is stored as `queued` before the request and never repeated automatically. A failure is shown to the team.

*Instead of:* retrying. Meta offers no idempotency key for messages, and a customer who gets the same text three times loses trust in all of them.

*Cost:* now and then a person has to press send again.

## 4. What belongs in n8n

n8n is good at connecting things and at changes by people who do not write code. It is a poor place for locks, tests and a conversation with several outcomes.

So the chat lives in the app, and n8n gets what surrounds it: news about leads, bookings and orders, the schedule for follow-ups, and the morning numbers. The app writes news into its own table in the same transaction as the change, and delivers it afterwards. Each event carries an id, because it can arrive twice.

*Instead of:* the whole assistant as an n8n workflow. It is quicker to a first version, but two messages in the same second already need a lock.

*Cost:* two places to look when something is missing. The Connections page shows what was delivered.

## 5. Supabase without its Data API

Supabase can serve tables straight to the browser, guarded by row level security. This app uses Supabase for Postgres, Auth and Realtime, but closes the tables.

*Why:* nearly every write needs a check across several rows, a call to Meta or the model. Policies for the reads alone would be a second copy of the permission rules.

*Cost:* every read passes through the app's server. Other tools have to use the app, not the database's public API.

Supabase was also chosen over Airtable: bookings, turns and duplicate webhooks depend on transactions and unique indexes, which Airtable does not have.

## 6. Recorded answers in the public demo

A public demo with a live model costs money for every visitor and every bot.

The suggested messages have answers recorded from real runs. A replay repeats the tool calls on the visitor's own shop and compares the results with the recording. If anything differs, nothing recorded is sent. A test does the same on every build.

*Cost:* a change to the catalogue, the tools or the prompt means recording again. Free text cannot be answered by the assistant without a key.

## 7. One assistant for every trade

The first version knew bikes: a tool filtered by rider height, and leads had a field for it. Every other shop would have needed its own code.

Now the owner writes what the shop is, what it sells and what to ask customers. A product has a name, a price and up to twelve details with labels of the owner's choice. The search puts the best match first and never hides the rest, because the model understands "for the school run" better than a word search does. What has consequences keeps a type of its own: price, stock, currency, delivery fee, bookable times, time zone.

*Instead of:* a set of fields per trade. Each new trade would be a release.

*Cost:* the model compares sizes itself, where a filter could not go wrong. It sees at most 30 products per search, so a large catalogue depends on good names and descriptions.

## 8. Every shop brings its own accounts

A shop needs access to WhatsApp, Instagram or Messenger, and a model that answers. One shared Meta app for all shops would need Meta's review as a technology provider before the first customer.

So an admin enters the shop's own tokens. Before anything is saved, the app reads the account from Meta with them, which proves that the shop may use it, and nobody can claim somebody else's number. Each shop has its own webhook address, where only its own app secret counts and only its own accounts can be written to.

Tokens and keys are encrypted with AES-256-GCM before they reach the database. The key is an environment variable, and each value is bound to its shop, so a copied database or a value moved to another row opens nothing. The browser never gets them back.

Whoever runs Counterhand can also set up one Meta app for all shops. Then an owner signs in with Facebook and shares a number or a page. This is easier for the owner, but works for strangers only after Meta's review, so entering tokens stays as the way that always works. The sign-in is a plain redirect, not Facebook's script: that keeps other people's code out of the page. What happens after it follows [Meta's sample app](https://github.com/fbsamples/business-messaging-sample-tech-provider-app) and the open code of [Botpress](https://github.com/botpress/botpress) and [Chatwoot](https://github.com/chatwoot/chatwoot).

*Instead of:* only the sign-in. No shop could start before the review.

*Cost:* two ways to connect. Without the sign-in, an owner has to create a Meta app, and everyone needs an Anthropic account. If `SECRETS_KEY` is lost, every shop has to enter its tokens again.
