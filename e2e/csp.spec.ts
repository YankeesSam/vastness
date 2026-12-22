import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";

// T-078: the built app ships a strict Content Security Policy as a meta tag (Pages cannot set headers), and the
// app runs under it without a single violation: scene, textures, topography, a spacecraft model, the tour.

async function watchViolations(page: Page) {
  const violations: string[] = [];
  await page.exposeFunction("__cspViolation", (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __cspViolation(v: string): void }).__cspViolation(
        `${e.effectiveDirective} ${e.blockedURI}`,
      );
    });
  });
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  return violations;
}

function directives(policy: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const part of policy.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) out.set(name, values);
  }
  return out;
}

test.describe("content security policy", () => {
  test("VN-GEN-009: strict policy in the page: default-src and connect-src 'self', no inline script", async ({
    page,
  }) => {
    await page.goto("./");
    const policy = await page
      .locator('meta[http-equiv="Content-Security-Policy"]')
      .getAttribute("content", { timeout: 5_000 });
    expect(policy).toBeTruthy();
    const d = directives(policy!);
    expect(d.get("default-src")).toEqual(["'self'"]);
    expect(d.get("connect-src")).toEqual(["'self'"]);
    expect(d.get("script-src")).toEqual(["'self'"]); // no 'unsafe-inline', no 'unsafe-eval'
    expect(d.get("object-src")).toEqual(["'none'"]);
    expect(d.get("base-uri")).toEqual(["'self'"]);
    expect(policy).not.toContain("unsafe-eval");

    // The policy is in force: an injected inline script does not run.
    const ran = await page.evaluate(async () => {
      const s = document.createElement("script");
      s.textContent = "window.__inlineRan = true";
      document.head.appendChild(s);
      await new Promise((r) => setTimeout(r, 50));
      return (window as unknown as { __inlineRan?: boolean }).__inlineRan === true;
    });
    expect(ran).toBe(false);
  });

  test("VN-GEN-009: the app runs under the policy without a violation", async ({ page }) => {
    const violations = await watchViolations(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(
      "./?t=2026-06-21T12:00:00Z&cam=499,1.2e4,-60,10&layers=bodies,textures,topography,names,labels,markers,trails,stars",
    );
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.waitForLoadState("networkidle");

    // A spacecraft with a 3D model (loaded by the GLTF loader, textures as blobs).
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("Voyager 1");
    await search.press("Enter");
    await page.waitForLoadState("networkidle");

    // The tour panel.
    await page.getByRole("button", { name: "How vast is it?" }).click();
    await page.keyboard.press("Escape");

    await page.waitForTimeout(500);
    expect(violations).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("VN-WEB-007: the embed runs in an iframe on another site, and its link opens the full app", async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    // Neither a response header nor the meta policy keeps other sites from framing the app.
    const headers = (await request.get("./")).headers();
    expect(headers["x-frame-options"]).toBeUndefined();
    expect(headers["content-security-policy"] ?? "").not.toContain("frame-ancestors");

    // A teacher's page: "localhost" is another site than the app's 127.0.0.1.
    const src = `${baseURL}?embed=1#v=1&t=2026-06-21T12:00:00Z`;
    const host = createServer((_req, res) => {
      res.setHeader("content-type", "text/html");
      res.end(`<!doctype html><title>Lesson</title><iframe title="Vastness" width="640" height="400" src="${src}">`);
    });
    await new Promise<void>((done) => host.listen(0, "127.0.0.1", done));
    try {
      const violations = await watchViolations(page);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://localhost:${(host.address() as AddressInfo).port}/`);

      const app = page.frameLocator("iframe");
      await expect(app.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 30_000 });
      await expect(app.getByRole("contentinfo", { name: "Time" })).toContainText("2026");
      await expect(app.getByRole("banner")).toHaveCount(0);
      await expect(app.getByRole("complementary")).toHaveCount(0);
      await expect(app.getByRole("dialog")).toHaveCount(0);
      const toggle = app.getByRole("button");
      await expect(toggle).toHaveCount(1);
      const was = await toggle.getAttribute("aria-label");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-label", was === "Play" ? "Pause" : "Play");

      const opened = context.waitForEvent("page");
      await app.getByRole("link", { name: /Vastness/ }).click();
      const full = await opened;
      // a second software-rendered page beside the first starts slowly
      await expect(full.getByRole("banner")).toBeVisible({ timeout: 25_000 });
      expect(new URL(full.url()).origin).toBe(new URL(baseURL!).origin);
      expect(full.url()).not.toContain("embed");
      expect(full.url()).toContain("2026-06-21");
      expect(violations).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      host.closeAllConnections();
      host.close();
    }
  });
});
