import { describe, expect, it } from "vitest";
import { matchesRule, privateReply } from "./comment-rule";
import { isGoodHour, isOptOut, planFollowUp, type QuietLead } from "./follow-up";
import { missingFacts, nextStage } from "./lead";
import { checkReply, collectEvidence } from "./reply-check";
import { formatShopTime, shopHour } from "./time";
import { DAY, HOUR } from "./types";
import { canReplyPrivately, canSend } from "./window";

/** Perth is eight hours ahead of UTC. */
const perth = (text: string) => new Date(`${text}+08:00`);
const later = (from: Date, ms: number) => new Date(from.getTime() + ms);
const NOON = perth("2027-02-02T12:00");

describe("messaging windows", () => {
  const wrote = (channel: "whatsapp" | "instagram") => ({ channel, lastInboundAt: NOON });

  it("allows a free reply up to and including 24 hours", () => {
    expect(canSend(wrote("whatsapp"), "machine", "text", later(NOON, DAY))).toEqual({ allowed: true });
  });

  it("wants a template on WhatsApp one millisecond later", () => {
    const now = later(NOON, DAY + 1);
    expect(canSend(wrote("whatsapp"), "person", "text", now)).toMatchObject({ allowed: false, code: "template_only" });
    expect(canSend(wrote("whatsapp"), "machine", "template", now)).toEqual({ allowed: true });
  });

  it("lets a person, but not the machine, answer on Instagram for 7 days", () => {
    const now = later(NOON, 7 * DAY);
    expect(canSend(wrote("instagram"), "person", "text", now)).toEqual({ allowed: true, tag: "HUMAN_AGENT" });
    expect(canSend(wrote("instagram"), "machine", "text", now)).toMatchObject({ allowed: false, code: "window_closed" });
    expect(canSend(wrote("instagram"), "person", "text", later(now, 1))).toMatchObject({ allowed: false });
  });

  it("has no templates outside WhatsApp", () => {
    expect(canSend(wrote("instagram"), "machine", "template", NOON)).toMatchObject({ allowed: false });
  });

  it("waits for the customer after a private reply to a comment", () => {
    const state = { channel: "instagram" as const, lastInboundAt: null };
    expect(canSend(state, "person", "text", NOON)).toMatchObject({ allowed: false, code: "waiting_for_answer" });
  });

  it("answers a comment privately once, within 7 days", () => {
    expect(canReplyPrivately({ createdAt: NOON, alreadyReplied: false }, later(NOON, 7 * DAY))).toBe(true);
    expect(canReplyPrivately({ createdAt: NOON, alreadyReplied: true }, NOON)).toBe(false);
    expect(canReplyPrivately({ createdAt: NOON, alreadyReplied: false }, later(NOON, 7 * DAY + 1))).toBe(false);
  });
});

describe("follow-ups", () => {
  const quiet = (change: Partial<QuietLead> = {}): QuietLead => ({
    channel: "whatsapp",
    stage: "contacted",
    handler: "ai",
    isOptedOut: false,
    hasBooking: false,
    lastInboundAt: NOON,
    lastOutboundAt: later(NOON, 60_000),
    followUpsSent: 0,
    ...change,
  });

  it("writes the next morning, not at 8 am, while the window is open", () => {
    expect(planFollowUp(quiet())).toEqual({ at: perth("2027-02-03T09:00"), kind: "text" });
  });

  it("moves to the evening before when the next shop hour would be too late", () => {
    const at = perth("2027-02-02T08:00");
    expect(planFollowUp(quiet({ lastInboundAt: at, lastOutboundAt: later(at, 1000) }))).toEqual({ at: perth("2027-02-02T18:00"), kind: "text" });
  });

  it("stays inside the 24-hour window and shop hours for every minute of the day", () => {
    for (let minute = 0; minute < 24 * 60; minute += 1) {
      const lastInboundAt = later(perth("2027-02-02T00:00"), minute * 60_000);
      const plan = planFollowUp(quiet({ lastInboundAt, lastOutboundAt: later(lastInboundAt, 5000) }));
      if (!plan.at) throw new Error(`No plan at minute ${minute}`);
      if (plan.kind === "text") expect(plan.at.getTime() - lastInboundAt.getTime()).toBeLessThan(DAY);
      expect(shopHour(plan.at)).toBeGreaterThanOrEqual(9);
      expect(shopHour(plan.at)).toBeLessThanOrEqual(18);
      expect(isGoodHour(plan.at)).toBe(true);
    }
  });

  it("sends a template three days after the first follow-up, on WhatsApp only", () => {
    const lastOutboundAt = perth("2027-02-03T09:00");
    expect(planFollowUp(quiet({ followUpsSent: 1, lastOutboundAt }))).toEqual({ at: perth("2027-02-06T09:00"), kind: "template" });
    expect(planFollowUp(quiet({ followUpsSent: 1, lastOutboundAt, channel: "instagram" })).at).toBeNull();
  });

  it.each<[string, Partial<QuietLead>]>([
    ["after two", { followUpsSent: 2 }],
    ["when opted out", { isOptedOut: true }],
    ["when a person has the chat", { handler: "person" }],
    ["when somebody has to look at it", { handler: "waiting" }],
    ["when won", { stage: "won" }],
    ["when lost", { stage: "lost" }],
    ["when a visit is booked", { hasBooking: true }],
    ["when it is our turn", { lastOutboundAt: later(NOON, -HOUR) }],
    ["when the customer never wrote", { lastInboundAt: null }],
  ])("stays quiet %s", (_, change) => {
    expect(planFollowUp(quiet(change)).at).toBeNull();
  });

  it("recognises a request to stop, not every use of the word", () => {
    expect(isOptOut("STOP")).toBe(true);
    expect(isOptOut(" stop. ")).toBe(true);
    expect(isOptOut("Can I stop by the shop?")).toBe(false);
  });
});

describe("lead stages", () => {
  const complete = { use: "commuting", riderHeightCm: 172, budget: 3000 };

  it("qualifies a lead once the facts are complete", () => {
    expect(nextStage("contacted", { type: "facts", facts: { use: "commuting" } })).toBe("contacted");
    expect(nextStage("contacted", { type: "facts", facts: complete })).toBe("qualified");
    expect(missingFacts({ use: "commuting" })).toEqual(["rider height", "budget"]);
  });

  it("never moves back and never closes a lead", () => {
    expect(nextStage("qualified", { type: "answered" })).toBe("qualified");
    expect(nextStage("won", { type: "commitment" })).toBe("won");
    expect(nextStage("lost", { type: "facts", facts: complete })).toBe("lost");
  });
});

describe("reply check", () => {
  const evidence = collectEvidence([{ products: [{ price: 2890, rangeKm: 90 }] }, { answer: "A deposit of A$200 holds a bike. Finance starts at 0% for 12 months." }]);

  it("passes prices that a tool returned", () => {
    expect(checkReply("The Harbour is A$2,890, and A$200 holds it at 0% for 12 months.", evidence)).toEqual([]);
  });

  it("stops an invented price, discount or total", () => {
    expect(checkReply("I can do $2,500 for you.", evidence)).toHaveLength(1);
    expect(checkReply("You get 10% off, or 15 per cent for two.", evidence)).toHaveLength(2);
  });

  it("does not take other numbers from a tool for prices", () => {
    expect(checkReply("It costs $90.", evidence)).toHaveLength(1);
  });

  it("may repeat the saved budget, but no other number the customer names", () => {
    expect(checkReply("With $3,000 you have two good options.", evidence, 3000)).toEqual([]);
    expect(checkReply("Yes, $2,600 as you said.", evidence, 3000)).toHaveLength(1);
  });

  it("stops Markdown and long texts", () => {
    expect(checkReply("**Hello**", evidence)).toHaveLength(1);
    expect(checkReply("a".repeat(701), evidence)).toHaveLength(1);
  });
});

describe("comment rules", () => {
  const rule = { keywords: ["price", "how much"], isEnabled: true };

  it("matches whole words in any case", () => {
    expect(matchesRule("PRICE??", rule)).toBe(true);
    expect(matchesRule("wow, how   much is it", rule)).toBe(true);
    expect(matchesRule("that is priceless", rule)).toBe(false);
    expect(matchesRule("price?", { ...rule, isEnabled: false })).toBe(false);
    expect(matchesRule("anything", { keywords: ["", "?"], isEnabled: true })).toBe(false);
  });

  it("answers with the current price", () => {
    expect(privateReply("Theo", { name: "Harbour", price: 2890, rangeKm: 90, stock: 2 })).toContain("A$2,890");
  });
});

it("writes shop time", () => {
  expect(formatShopTime(perth("2027-02-04T10:00"))).toBe("Thursday 4 February, 10:00 am");
});
