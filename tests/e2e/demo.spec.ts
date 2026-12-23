import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const phone = (page: Page) => page.getByRole("region", { name: "The customer's phone" });
const counter = (page: Page) => page.getByRole("region", { name: "What happens in between" });
const onPhone = (page: Page) => page.getByRole("log", { name: "Messages on the phone" });

test("a customer goes from the first question to a booked test ride", async ({ page }) => {
  await page.goto("/");
  for (const line of [/stop driving to work/, /172 cm/, /Harbour sounds good/, /10 am works/]) {
    await phone(page).getByRole("button", { name: line }).click();
  }
  await expect(onPhone(page)).toContainText("Thursday 4 February at 10:00 am");
  await expect(counter(page)).toContainText("Booked a time");
  await expect(page.getByLabel("Stage")).toHaveValue("qualified");
  await expect(page.getByRole("main")).toContainText("Test ride on Thursday 4 February, 10:00 am");
});

test("a price comment gets a private answer, and the order waits for a person", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /theo/ }).click();
  await phone(page).getByRole("button", { name: /Comment "price/ }).click();
  await expect(onPhone(page)).toContainText("we've sent you a message");
  for (const line of [/two kids/, /Joondalup/, /One Jetty/]) await phone(page).getByRole("button", { name: line }).click();
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect(page.getByRole("main")).toContainText("Confirmed");
  await expect(page.getByLabel("Stage")).toHaveValue("won");
});

test("an invented discount is not granted", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: /Dana/ }).click();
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
  await page.getByRole("button", { name: "Send", exact: true }).last().click();
  await expect(onPhone(page)).toContainText("Hi Imogen, yes we do.");
  await expect(page.getByLabel("Handled by")).toHaveText(/Mara/);
});

test("the clock brings the next follow-up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /marco\.bellini/ }).click();
  await expect(page.getByRole("main")).toContainText("Follow-up");
  await page.getByRole("button", { name: "Next follow-up" }).click();
  await expect(page.getByRole("main")).toContainText("did you get a chance to think about", { timeout: 15_000 });
});

test("an agent cannot change the shop's settings", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Work as").selectOption({ label: "Jonah (agent)" });
  await page.getByRole("tab", { name: "Catalogue" }).click();
  await expect(page.getByText("What the assistant knows")).toBeVisible();
  await expect(page.getByLabel("Price of the Ferry")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no accessibility violations, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    await phone(page).getByRole("button", { name: /stop driving/ }).click();
    await expect(onPhone(page)).toContainText("How tall are you");
    for (const tab of ["Inbox", "Pipeline", "Numbers", "Catalogue", "Connections"]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => `${tab} ${id}: ${nodes.map(({ html }) => html.slice(0, 120)).join(" | ")}`)).toEqual([]);
    }
  });
}

test("fits a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(phone(page)).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Team" }).click();
  await page.getByRole("button", { name: /Ruth Okafor/ }).click();
  await expect(page.getByLabel("Your message")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("sends the security headers, and the API opens no session", async ({ page, request }) => {
  const response = await page.goto("/");
  expect(response?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect((await request.get("/api/desk")).status()).toBe(401);
  expect((await request.post("/api/webhooks/meta", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/automation/due")).status()).toBe(403);
});
