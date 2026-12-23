import { describe, expect, it } from "vitest";
import { matchesRule, privateReply } from "./comment-rule";
import { followUp, isGoodHour, isOptOut, planFollowUp, type QuietLead } from "./follow-up";
import { missingFacts, nextStage } from "./lead";
import { formatMoney } from "./money";
import { checkReply, collectEvidence } from "./reply-check";
import { freeSlots } from "./slots";
import { atShopHour, formatShopTime, formatTime, isTimeZone, shopHour } from "./time";
import { DAY, HOUR } from "./types";
import { canReplyPrivately, canSend } from "./window";

/** Perth is eight hours ahead of UTC. */
const perth = (text: string) => new Date(`${text}+08:00`);
const PERTH = "Australia/Perth";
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
    expect(planFollowUp(quiet(), PERTH)).toEqual({ at: perth("2027-02-03T09:00"), kind: "text" });
  });

  it("moves to the evening before when the next shop hour would be too late", () => {
    const at = perth("2027-02-02T08:00");
    expect(planFollowUp(quiet({ lastInboundAt: at, lastOutboundAt: later(at, 1000) }), PERTH)).toEqual({ at: perth("2027-02-02T18:00"), kind: "text" });
  });

  it("stays inside the 24-hour window and shop hours for every minute of the day", () => {
    for (let minute = 0; minute < 24 * 60; minute += 1) {
      const lastInboundAt = later(perth("2027-02-02T00:00"), minute * 60_000);
      const plan = planFollowUp(quiet({ lastInboundAt, lastOutboundAt: later(lastInboundAt, 5000) }), PERTH);
      if (!plan.at) throw new Error(`No plan at minute ${minute}`);
      if (plan.kind === "text") expect(plan.at.getTime() - lastInboundAt.getTime()).toBeLessThan(DAY);
      expect(shopHour(plan.at, PERTH)).toBeGreaterThanOrEqual(9);
      expect(shopHour(plan.at, PERTH)).toBeLessThanOrEqual(18);
      expect(isGoodHour(plan.at, PERTH)).toBe(true);
    }
  });

  it("sends a template three days after the first follow-up, on WhatsApp only", () => {
    const lastOutboundAt = perth("2027-02-03T09:00");
    expect(planFollowUp(quiet({ followUpsSent: 1, lastOutboundAt }), PERTH)).toEqual({ at: perth("2027-02-06T09:00"), kind: "template" });
    expect(planFollowUp(quiet({ followUpsSent: 1, lastOutboundAt, channel: "instagram" }), PERTH).at).toBeNull();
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
    expect(planFollowUp(quiet(change), PERTH).at).toBeNull();
  });

  it("recognises a request to stop, not every use of the word", () => {
    expect(isOptOut("STOP")).toBe(true);
    expect(isOptOut(" stop. ")).toBe(true);
    expect(isOptOut("Can I stop by the shop?")).toBe(false);
  });
});

describe("lead stages", () => {
  const complete = { need: "commuting", budget: 3000 };

  it("qualifies a lead once the facts are complete", () => {
    expect(nextStage("contacted", { type: "facts", facts: { need: "commuting" } })).toBe("contacted");
    expect(nextStage("contacted", { type: "facts", facts: complete })).toBe("qualified");
    expect(missingFacts({ need: "commuting" })).toEqual(["budget"]);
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

  it.each<[string, number]>([
    ["Only $19.99 today", 19.99],
    ["Giá là 2.890.000đ ạ", 2_890_000],
    ["Giá 2,89 triệu ạ", 2_890_000],
    ["Giá 200k thôi", 200_000],
    ["Das kostet 1.299,50 €", 1299.5],
    ["It is EUR 80", 80],
    ["It is 80 euros", 80],
    ["It is 80$.", 80],
    ["₫2,890,000 in total", 2_890_000],
  ])("reads the price in %j", (text, price) => {
    expect(checkReply(text, collectEvidence([{ price }]))).toEqual([]);
    expect(checkReply(text, collectEvidence([{ price: price + 1 }]))).toHaveLength(1);
  });

  it.each(["Room for 2 children and 80 kg", "Open from 10 to 17", "Call 0400 555 011", "It takes 3 trips", "A 10 m cable"])("sees no price in %j", (text) => {
    expect(checkReply(text, evidence)).toEqual([]);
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
    expect(privateReply("Theo", { name: "Harbour", price: 2890, stock: 2 }, "AUD")).toContain("costs A$2,890 and is available now");
    expect(privateReply("Theo", { name: "Harbour", price: 2890, stock: 0 }, "AUD")).toContain("on back order");
    expect(privateReply("Theo", { name: "Consultation", price: 45.5, stock: null }, "GBP")).toContain("£45.50 and is available now");
  });
});

it("writes shop time", () => {
  expect(formatShopTime(perth("2027-02-04T10:00"), PERTH)).toBe("Thursday 4 February, 10:00 am");
});

describe("shop time", () => {
  const NEW_YORK = "America/New_York";

  it("follows the clocks when they change", () => {
    // Clocks in New York go forward on 14 March 2027.
    expect(atShopHour(new Date("2027-03-13T17:00:00Z"), 9, NEW_YORK).toISOString()).toBe("2027-03-13T14:00:00.000Z");
    expect(atShopHour(new Date("2027-03-13T17:00:00Z"), 9, NEW_YORK, 1).toISOString()).toBe("2027-03-14T13:00:00.000Z");
    // And back on 7 November.
    expect(atShopHour(new Date("2027-11-06T17:00:00Z"), 9, NEW_YORK, 1).toISOString()).toBe("2027-11-07T14:00:00.000Z");
  });

  it("shows every hour of a year as it was asked for", () => {
    const start = new Date("2027-01-01T12:00:00Z");
    for (let day = 0; day < 365; day += 1) {
      for (const hour of [0, 9, 12.5, 18]) expect(shopHour(atShopHour(start, hour, NEW_YORK, day), NEW_YORK)).toBe(hour);
    }
  });

  it("names the same moment differently in two shops", () => {
    const at = new Date("2027-02-02T01:12:00Z");
    expect(formatTime(at, PERTH)).toBe("9:12 am");
    expect(formatTime(at, "Asia/Ho_Chi_Minh")).toBe("8:12 am");
  });

  it("knows which zones exist", () => {
    expect(isTimeZone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });
});

describe("free times", () => {
  const shop = { timeZone: PERTH, bookingDays: [2, 3, 4, 5, 6], bookingTimes: ["10:00", "15:30"] };

  it("offers the next four booking days, without the taken times", () => {
    const slots = freeSlots(NOON, [perth("2027-02-03T10:00")], shop);
    expect(slots.map(({ label }) => label)).toEqual([
      "Wednesday 3 February, 3:30 pm",
      ...["Thursday 4", "Friday 5", "Saturday 6"].flatMap((day) => [`${day} February, 10:00 am`, `${day} February, 3:30 pm`]),
    ]);
  });

  it("offers nothing when the shop has set no days or times", () => {
    expect(freeSlots(NOON, [], { ...shop, bookingDays: [] })).toEqual([]);
    expect(freeSlots(NOON, [], { ...shop, bookingTimes: [] })).toEqual([]);
  });
});

it("writes money the way each currency is written", () => {
  expect([formatMoney(2890, "AUD"), formatMoney(19.5, "USD"), formatMoney(2_890_000, "VND")]).toEqual(["A$2,890", "$19.50", "₫2,890,000"]);
});

it("writes follow-ups in the shop's name, and the template with its parameters", () => {
  const shop = { name: "Nhà Gốm", visitName: null };
  expect(followUp("text", shop, "Lan Pham", null).body).toBe("Hi Lan, did you get a chance to think about it? I'm happy to answer questions.");
  expect(followUp("template", shop, "Lan Pham", "Blue bowl")).toMatchObject({ body: expect.stringContaining("this is Nhà Gốm. You asked us about Blue bowl."), template: { parameters: ["Lan", "Blue bowl"] } });
});
