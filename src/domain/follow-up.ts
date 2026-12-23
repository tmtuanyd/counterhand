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
export function planFollowUp(lead: QuietLead): FollowUpPlan {
  if (lead.isOptedOut) return none("The customer asked not to be messaged.");
  if (lead.stage === "won" || lead.stage === "lost") return none("The lead is closed.");
  if (lead.handler !== "ai") return none("A person has this chat.");
  if (lead.hasBooking) return none("A visit is booked.");
  const { lastInboundAt, lastOutboundAt } = lead;
  if (!lastInboundAt || !lastOutboundAt) return none("The customer has not written to us yet.");
  if (lastOutboundAt <= lastInboundAt) return none("It is our turn to answer.");

  if (lead.followUpsSent === 0) {
    const at = firstFollowUp(lastInboundAt, lastOutboundAt);
    if (at) return { at, kind: "text" };
  }
  if (lead.channel !== "whatsapp") return none("Automatic messages stop 24 hours after the customer's last one.");
  if (lead.followUpsSent >= 2) return none("Two follow-ups were sent. That is the limit.");
  return { at: withinShopHours(new Date(lastOutboundAt.getTime() + 3 * DAY)), kind: "template" };
}

/** About 20 hours later, in shop hours, while a free message is still allowed. */
function firstFollowUp(lastInboundAt: Date, lastOutboundAt: Date): Date | null {
  const latest = windowClosesAt(lastInboundAt).getTime() - MARGIN;
  const wished = withinShopHours(new Date(lastOutboundAt.getTime() + 20 * HOUR));
  if (wished.getTime() <= latest) return wished;
  // Too late: take the last shop hour before the window closes, unless we wrote only just before.
  const last = shopHour(new Date(latest)) >= OPENS ? new Date(Math.min(latest, atShopHour(new Date(latest), CLOSES).getTime())) : atShopHour(new Date(latest - DAY), CLOSES);
  return last.getTime() - lastOutboundAt.getTime() >= 4 * HOUR ? last : null;
}

function withinShopHours(at: Date): Date {
  const hour = shopHour(at);
  if (hour < OPENS) return atShopHour(at, OPENS);
  if (hour >= CLOSES) return atShopHour(new Date(at.getTime() + DAY), OPENS);
  return at;
}

/** What became due outside these hours waits for the morning. */
export function isGoodHour(now: Date): boolean {
  return shopHour(now) >= OPENS && shopHour(now) < CLOSES + GRACE;
}

/** The template's text must be the one Meta approved, word for word. */
export function followUpText(kind: "text" | "template", customer: string, product: string | null): string {
  const firstName = customer.split(" ")[0] ?? customer;
  if (kind === "text") return `Hi ${firstName}, did you get a chance to think about the ${product ?? "bikes"}? I'm happy to answer questions or book you a free test ride.`;
  return `Hi ${firstName}, this is Tidewater Bikes. You asked us about the ${product ?? "bikes"}. Are you still looking? Reply STOP and we won't write again.`;
}

/** Whole-message matches only: "stop by the shop" is not a request to be left alone. */
export function isOptOut(text: string): boolean {
  return /^\s*(stop|unsubscribe|opt[ -]?out|stop messaging me|no more messages)\s*[.!]*\s*$/i.test(text);
}
