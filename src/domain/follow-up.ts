import type { ShopProfile } from "./shop";
import { atShopHour, shopHour } from "./time";
import { DAY, HOUR, type Channel, type Handler, type Stage } from "./types";
import { windowClosesAt } from "./window";

const OPENS = 9;
/** Nothing is planned later than this. */
const CLOSES = 18;
/** The scheduler may run some minutes late, so sending goes on a little longer than planning. */
const GRACE = 1;
/** Room to send before the 24-hour window closes. */
const MARGIN = HOUR / 2;

export interface QuietLead {
  channel: Channel;
  stage: Stage;
  handler: Handler;
  isOptedOut: boolean;
  hasBooking: boolean;
  lastInboundAt: Date | null;
  lastOutboundAt: Date | null;
  followUpsSent: number;
}

export type FollowUpPlan = { at: Date; kind: "text" | "template" } | { at: null; reason: string };

const none = (reason: string): FollowUpPlan => ({ at: null, reason });

/** Decides whether a customer who went quiet hears from us again, when, and in which form. */
export function planFollowUp(lead: QuietLead, timeZone: string): FollowUpPlan {
  if (lead.isOptedOut) return none("The customer asked not to be messaged.");
  if (lead.stage === "won" || lead.stage === "lost") return none("The lead is closed.");
  if (lead.handler !== "ai") return none("A person has this chat.");
  if (lead.hasBooking) return none("A visit is booked.");
  const { lastInboundAt, lastOutboundAt } = lead;
  if (!lastInboundAt || !lastOutboundAt) return none("The customer has not written to us yet.");
  if (lastOutboundAt <= lastInboundAt) return none("It is our turn to answer.");

  if (lead.followUpsSent === 0) {
    const at = firstFollowUp(lastInboundAt, lastOutboundAt, timeZone);
    if (at) return { at, kind: "text" };
  }
  if (lead.channel !== "whatsapp") return none("Automatic messages stop 24 hours after the customer's last one.");
  if (lead.followUpsSent >= 2) return none("Two follow-ups were sent. That is the limit.");
  return { at: withinShopHours(new Date(lastOutboundAt.getTime() + 3 * DAY), timeZone), kind: "template" };
}

/** About 20 hours later, in shop hours, while a free message is still allowed. */
function firstFollowUp(lastInboundAt: Date, lastOutboundAt: Date, timeZone: string): Date | null {
  const latest = windowClosesAt(lastInboundAt).getTime() - MARGIN;
  const wished = withinShopHours(new Date(lastOutboundAt.getTime() + 20 * HOUR), timeZone);
  if (wished.getTime() <= latest) return wished;
  // Too late: take the last shop hour before the window closes, unless we wrote only just before.
  const isOpenThen = shopHour(new Date(latest), timeZone) >= OPENS;
  const last = isOpenThen ? new Date(Math.min(latest, atShopHour(new Date(latest), CLOSES, timeZone).getTime())) : atShopHour(new Date(latest), CLOSES, timeZone, -1);
  return last.getTime() - lastOutboundAt.getTime() >= 4 * HOUR ? last : null;
}

function withinShopHours(at: Date, timeZone: string): Date {
  const hour = shopHour(at, timeZone);
  if (hour < OPENS) return atShopHour(at, OPENS, timeZone);
  if (hour >= CLOSES) return atShopHour(at, OPENS, timeZone, 1);
  return at;
}

/** What became due outside these hours waits for the morning. */
export function isGoodHour(now: Date, timeZone: string): boolean {
  const hour = shopHour(now, timeZone);
  return hour >= OPENS && hour < CLOSES + GRACE;
}

/** Every follow-up of the assistant, and the one template Meta has to approve before it can be sent. */
export function followUp(kind: "text" | "template", { name, visitName }: Pick<ShopProfile, "name" | "visitName">, customer: string, product: string | null) {
  const firstName = customer.split(" ")[0] ?? customer;
  if (kind === "text") {
    const offer = visitName ? `answer questions or book you a ${visitName}` : "answer questions";
    return { body: `Hi ${firstName}, did you get a chance to think about ${product ? `the ${product}` : "it"}? I'm happy to ${offer}.` };
  }
  const topic = product ?? "our products";
  return {
    // The approved text, word for word, with the parameters in the places of {{1}} and {{2}}.
    body: `Hi ${firstName}, this is ${name}. You asked us about ${topic}. Are you still looking? Reply STOP and we won't write again.`,
    template: { name: FOLLOW_UP_TEMPLATE, parameters: [firstName, topic] },
  };
}

const FOLLOW_UP_TEMPLATE = "quiet_lead_followup";

/** Whole-message matches only: "stop by the shop" is not a request to be left alone. */
export function isOptOut(text: string): boolean {
  return /^\s*(stop|unsubscribe|opt[ -]?out|stop messaging me|no more messages)\s*[.!]*\s*$/i.test(text);
}
