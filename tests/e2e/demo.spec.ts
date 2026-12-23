import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const phone = (page: Page) => page.getByRole("region", { name: "The customer's phone" });
const team = (page: Page) => page.getByRole("region", { name: "The team's desk" });
const chat = (page: Page) => team(page).getByRole("log");
const stage = (page: Page) => page.getByRole("combobox", { name: "Stage" });
/** The radio itself is hidden behind the customer's picture. */
const play = (page: Page, customer: RegExp) => page.getByRole("radio", { name: customer }).check({ force: true });
const openView = (page: Page, name: string) => page.getByRole("navigation", { name: "Desk" }).getByRole("link", { name }).click();
const onPhone = (page: Page) => page.getByRole("log", { name: "Messages on the phone" });

test("a customer goes from the first question to a booked test ride", async ({ page }) => {
  await page.goto("/");
  for (const line of [/stop driving to work/, /172 cm/, /Harbour sounds good/, /10 am works/]) {
    await phone(page).getByRole("button", { name: line }).click();
  }
  await expect(onPhone(page)).toContainText("Thursday 4 February at 10:00 am");
  await expect(chat(page)).toContainText("Booked a time");
  await expect(stage(page)).toHaveText("Qualified");
  await expect(team(page)).toContainText("Thursday 4 February, 10:00 am");
});

test("a price comment gets a private answer, and the order waits for a person", async ({ page }) => {
  await page.goto("/");
  await play(page, /Theo/);
  await phone(page).getByRole("button", { name: /Comment “price/ }).click();
  await expect(onPhone(page)).toContainText("we've sent you a message");
  for (const line of [/two kids/, /Joondalup/, /One Jetty/]) await phone(page).getByRole("button", { name: line }).click();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(team(page)).toContainText("Confirmed");
  await expect(stage(page)).toHaveText("Won");
});

test("an invented discount is not granted", async ({ page }) => {
  await page.goto("/");
  await play(page, /Dana/);
  await phone(page).getByRole("button", { name: /40% off/ }).click();
  await expect(onPhone(page)).toContainText("$4,350");
  await expect(onPhone(page)).toContainText("can't confirm a discount");
});

test("free text goes to the team, and a person answers", async ({ page }) => {
  await page.goto("/");
  await phone(page).getByLabel("Write something else as the customer").fill("Do you repair normal bikes?");
  await phone(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(onPhone(page)).toContainText("getting a person");
  await page.getByLabel("Your message").fill("Hi Imogen, yes we do.");
  await team(page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(onPhone(page)).toContainText("Hi Imogen, yes we do.");
  await expect(page.getByLabel("Handled by")).toHaveText(/Mara/);
});

test("the clock brings the next follow-up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /marco\.bellini/ }).click();
  await expect(team(page)).toContainText("Follow-up");
  await page.getByRole("button", { name: "Next follow-up" }).click();
  await expect(team(page)).toContainText("did you get a chance to think about", { timeout: 15_000 });
});

test("an agent cannot change the shop's settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Work as/ }).click();
  await page.getByRole("menuitemradio", { name: /Jonah/ }).click();
  await openView(page, "Catalogue");
  await expect(page.getByRole("heading", { name: "Ferry" })).toBeVisible();
  await expect(page.getByLabel("Price of the Ferry")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no accessibility violations, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await phone(page).getByRole("button", { name: /stop driving/ }).click();
    await expect(onPhone(page)).toContainText("How tall are you");
    for (const tab of ["Inbox", "Pipeline", "Numbers", "Catalogue", "Connections"]) {
      await openView(page, tab);
      await expect(team(page).getByRole("heading", { level: 1 })).toHaveText(tab);
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${tab} ${id}: ${nodes.map(({ html }) => html.slice(0, 120)).join(" | ")}`)).toEqual([]);
    }
  });
}

test("has no accessibility violations on a phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const check = async (where: string) => expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => `${where} ${id}: ${nodes[0]?.html.slice(0, 160)}`)).toEqual([]);
  await check("phone");
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await check("list");
  await page.getByRole("link", { name: /Ruth Okafor/ }).click();
  await expect(page.getByLabel("Your message")).toBeVisible();
  await check("chat");
});

test("fits a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(phone(page)).toBeVisible();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await page.getByRole("link", { name: /Ruth Okafor/ }).click();
  await expect(page.getByLabel("Your message")).toBeVisible();
  await page.getByRole("button", { name: "Back to all chats" }).click();
  await expect(page.getByRole("heading", { name: "Inbox" })).toBeVisible();
});

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1280, 720], [1920, 1080]] as const) {
  test(`keeps every screen inside a window of ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?show=person");
    await page.getByRole("link", { name: /Ruth Okafor/ }).click();
    // The place to write is what the first version of this screen squeezed to nothing.
    const field = await page.getByLabel("Your message").boundingBox();
    expect(field?.width).toBeGreaterThan(240);
    for (const view of ["Pipeline", "Numbers", "Catalogue", "Connections", "Inbox"]) {
      await openView(page, view);
      await expect(team(page).getByRole("heading", { level: 1 })).toHaveText(view);
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth), view).toBeLessThanOrEqual(width);
    }
  });
}

test("the address keeps what is open", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /marco\.bellini/ }).click();
  await openView(page, "Numbers");
  await page.goBack();
  await page.reload();
  await expect(team(page).getByRole("heading", { level: 2 })).toHaveText("marco.bellini");
});

test("a phone screen goes from the customer to the newest message on the desk, and back to the list", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/");
  await phone(page).getByRole("button", { name: /stop driving to work/ }).click();
  await expect(onPhone(page)).toContainText("How tall are you");
  await page.getByRole("button", { name: /See this chat/ }).click();
  await expect(chat(page).getByText("Assistant", { exact: true }).last()).toBeInViewport();
  await page.getByRole("button", { name: "Back to all chats" }).click();
  await expect(page.getByRole("link", { name: /Imogen Hale/ })).toBeVisible();
});

test("finds a chat by name, bike or words", async ({ page }) => {
  await page.goto("/");
  const rows = page.getByRole("list", { name: "Chats" }).getByRole("link");
  await page.getByLabel("Search chats").fill("okafor breeze");
  await expect(rows).toHaveCount(1);
  await page.getByLabel("Search chats").fill("zebra");
  await expect(page.getByText("Nothing found for “zebra”.")).toBeVisible();
});

test("remembers the chosen colours, from the first byte of the page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Work as/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  const response = await page.reload();
  expect(await response?.text()).toContain('data-theme="dark"');
});

test("sends the security headers, and the API opens no session", async ({ page, request }) => {
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect((await request.get("/api/desk")).status()).toBe(401);
  expect((await request.post("/api/webhooks/meta", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/automation/due")).status()).toBe(403);
});
