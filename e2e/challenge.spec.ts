import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// T-274 (VN-WEB-008): a challenge made in one page is asked and checked in another, with nothing sent anywhere.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const QUESTION = "Find the day Voyager 1 crossed the heliopause";

test("VN-WEB-008: a challenge link asks its question and checks the answer in the view", async ({
  context,
  page,
  baseURL,
}) => {
  test.slow(); // two full pages in SwiftShader
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const requests: string[] = [];
  context.on("request", (r) => requests.push(r.url()));

  await page.goto("./?t=2012-08-25T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Make a challenge" }).click();
  const dialog = page.getByRole("dialog", { name: "Make a challenge" });
  await dialog.getByLabel("Question").fill(QUESTION);
  const made = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(made.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: "Copy challenge link" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).hash).toBe(`#v=1&q=${encodeURIComponent(QUESTION)}&a=2012-08-25,30`);
  await page.close();

  const student = await context.newPage();
  await student.goto(link);
  await expect(student.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const panel = student.getByRole("region", { name: "Challenge" });
  await expect(panel).toContainText(QUESTION);
  await panel.getByRole("button", { name: "Check" }).click();
  await expect(panel.getByRole("status")).toContainText("Not yet");
  const asked = await new AxeBuilder({ page: student }).withTags(WCAG).analyze();
  expect(asked.violations.map((v) => v.id)).toEqual([]);

  // a reload keeps the question: the address carries it with the view
  await expect.poll(() => new URL(student.url()).hash).toMatch(/&l=.*&q=/);
  await student.reload();
  await expect(panel).toContainText(QUESTION);

  const bar = student.getByRole("contentinfo", { name: "Time" });
  await bar.getByRole("button", { name: /^Change time/ }).click();
  const picker = bar.getByLabel("Date and time", { exact: true });
  await picker.fill("2012-09-10T00:00:00");
  await picker.press("Enter");
  await student.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Check" }).click();
  await expect(panel.getByRole("status")).toContainText("Correct! The answer: 2012-08-25");
  await student.screenshot({ path: test.info().outputPath("challenge.png") });

  // nothing leaves the site, and the question never reaches its server
  const origin = new URL(baseURL!).origin;
  expect(requests.filter((u) => /^https?:/.test(u) && new URL(u).origin !== origin)).toEqual([]);
  expect(requests.filter((u) => u.includes("#") || /[?&]q=|Voyager(%20|\+| )1/.test(u))).toEqual([]);
});
