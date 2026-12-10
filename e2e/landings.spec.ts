import { expect, test, type Page } from "@playwright/test";

// T-138 (VN-EXT-029): landing sites fixed to the surface of the Moon and Mars, shown near their body from the landing
// date, picked into the info panel with the published coordinates, their frame and source, and the status.

async function choose(page: Page, query: string, name: string) {
  const search = page.getByRole("combobox", { name: "Search objects" });
  await search.fill(query);
  await expect(page.getByRole("region", { name: "Landing sites" }).getByRole("button")).toContainText([name]);
  await search.press("Enter");
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test.describe("landing sites", () => {
  test("VN-EXT-029: on Mars, Perseverance is marked on the ground and its panel gives the published site", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./?t=2026-06-01T00:00:00Z&cam=499,30000,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "perseverance", "Perseverance");
    await expect(canvas).toHaveAttribute("data-follow", /^\d+$/);
    await expect(page.getByText("Landing site on Mars", { exact: true })).toBeVisible();
    const facts = page.getByLabel("Landing facts");
    await expect(facts).toContainText("2021-02-18 on Mars");
    await expect(facts).toContainText("18.4447° N, 77.4508° E");
    await expect(facts).toContainText("Mars IAU 2000, planetocentric, east longitude");
    await expect(page.locator("[data-landing-status]")).toHaveAttribute("data-landing-status", "operating");
    // looking straight down on the site: it and its neighbours in Jezero's region are labelled, none from the far side
    await expect(canvas).toHaveAttribute("data-labels", /Perseverance/);
    await expect(canvas).not.toHaveAttribute("data-labels", /Curiosity|Viking 1|Opportunity/);
    await expect(page.getByTestId("no-position")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("VN-EXT-029, VN-SCN-009: on comet 67P, Philae sits on the shape at Abydos (T-189)", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./?t=2015-01-01T00:00:00Z&cam=1000012,30,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "philae", "Philae");
    await expect(canvas).toHaveAttribute("data-follow", /^\d+$/);
    await expect(page.getByText("Landing site on Churyumov-Gerasimenko", { exact: true })).toBeVisible();
    const facts = page.getByLabel("Landing facts");
    await expect(facts).toContainText("2014-11-12 on Churyumov-Gerasimenko");
    await expect(facts).toContainText("8.04° S, 1.6° W");
    await expect(canvas).toHaveAttribute("data-labels", /Philae/);
    await expect(page.getByTestId("no-position")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const [query, name, body, bodyName, date] of [
    ["nightingale", "Nightingale", 20101955, "Bennu", "2020-10-20"],
    ["near shoemaker", "NEAR Shoemaker", 20000433, "Eros", "2001-02-12"],
  ] as const)
    test(`VN-EXT-029, VN-EXT-024: ${name} sits on ${bodyName}'s shape, drawn with its layer off (T-190..T-192)`, async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`./?t=2024-01-01T00:00:00Z&cam=${body},${body === 20000433 ? 200 : 5},0,10`);
      const canvas = page.locator("canvas");
      await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
      await choose(page, query, name);
      await expect(page.getByText(`Landing site on ${bodyName}`, { exact: true })).toBeVisible();
      await expect(page.getByLabel("Landing facts")).toContainText(`${date} on ${bodyName}`);
      // the Asteroids layer is off by default; the body under the selected site is drawn with its measured shape
      await expect(canvas).toHaveAttribute("data-shapes", new RegExp(`(^|,)${body}(,|$)`), { timeout: 15_000 });
      await expect(canvas).toHaveAttribute("data-labels", new RegExp(name));
      await page.waitForTimeout(500);
      await page.screenshot({ path: test.info().outputPath(`${query.replace(" ", "-")}.png`) });
      expect(errors).toEqual([]);
    });

  test("VN-EXT-029: before its landing date a site is not shown and the panel says when it landed", async ({
    page,
  }) => {
    await page.goto("./?t=2020-01-01T00:00:00Z&cam=499,30000,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "perseverance", "Perseverance");
    await expect(page.getByTestId("no-position")).toHaveText(
      "Perseverance had not landed yet at this time (landed 2021-02-18).",
    );
    await expect(canvas).not.toHaveAttribute("data-labels", /Perseverance/);
  });

  test("VN-EXT-029: on the Moon, Apollo 11 turns with the Moon and is picked into its panel", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./?t=2026-06-01T00:00:00Z&cam=301,20000,0,0");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "apollo 11", "Apollo 11");
    await expect(page.getByText("Landing site on the Moon", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Landing facts")).toContainText("0.67416° N, 23.47314° E");
    await expect(page.getByRole("link", { name: /Apollo Landing Site Coordinates/ })).toHaveAttribute(
      "href",
      "https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html",
    );
    await expect(canvas).toHaveAttribute("data-labels", /Apollo 11/);
    // Surveyor 5 landed about 25 km away: in view; Chang'e 6 on the far side is not
    await expect(canvas).toHaveAttribute("data-labels", /Surveyor 5/);
    await expect(canvas).not.toHaveAttribute("data-labels", /Chang'e 6/);
    // clicking the site's marker in the middle of the view selects it again after clearing
    await page.keyboard.press("Escape");
    const box = (await canvas.boundingBox())!;
    // T-151 (D-025): the followed site sits in the centre of the area the panels leave free
    const [sx, sy] = (await canvas.getAttribute("data-view-shift"))!.split(",").map(Number);
    await page.mouse.click(box.x + box.width / 2 + sx!, box.y + box.height / 2 + sy!);
    await expect(page.getByRole("heading", { name: "Apollo 11" })).toBeVisible();
  });

  test("VN-EXT-030: Curiosity's panel shows its library image, then recent raw images with sol and date", async ({
    page,
  }) => {
    const loaded: string[] = [];
    page.on("response", (r) => {
      if (/\/images\/.+\.jpg$/.test(r.url()) && r.ok()) loaded.push(r.url());
    });
    await page.goto("./?t=2026-06-01T00:00:00Z&cam=499,30000,0,10");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "curiosity", "Curiosity");
    const fig = page.locator("[data-images]");
    await expect(fig).toHaveAttribute("data-image", "PIA24543");
    await expect(fig).toContainText("NASA ID PIA24543");
    await page.getByRole("button", { name: "Next image" }).click();
    await expect(fig).toHaveAttribute("data-raw", "1");
    await expect(fig).toContainText(/sol \d+, \d{4}-\d{2}-\d{2} · raw image /);
    await expect(fig).toContainText("raw, unprocessed image");
    await expect.poll(() => loaded.length).toBeGreaterThanOrEqual(2);
  });

  test("VN-EXT-031: on Mars the rovers' paths are drawn up to the time shown, with the distance driven", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // 2016-01-01 is Curiosity's sol 1209 (sol 1000 was 2015-05-31) and before Perseverance landed
    await page.goto("./?t=2016-01-01T00:00:00Z&cam=499,30000,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // Spirit's path ends at its last published sol (2209, 2010); Opportunity is still driving
    await expect(canvas).toHaveAttribute(
      "data-traverse",
      /^Mars Pathfinder and Sojourner:80,Spirit:\d+,Opportunity:\d+,Curiosity:\d+$/,
    );
    const early = Number((await canvas.getAttribute("data-traverse"))!.match(/Curiosity:(\d+)/)![1]);
    await choose(page, "curiosity", "Curiosity");
    await expect(page.locator("[data-driven]")).toContainText(/^1\d\.\d\d km by sol 1209\./);
    // T-149: MER counts the landing sol as sol 1; 2016-01-01 is Opportunity's sol 4243
    await choose(page, "opportunity", "Opportunity");
    await expect(page.locator("[data-driven]")).toContainText(/^4\d\.\d\d km by sol 4243\./);
    await choose(page, "spirit", "Spirit");
    await expect(page.locator("[data-driven]")).toContainText(/^7\.09 km by sol 2209, the latest published waypoint/);
    // later both rovers are on the map, Curiosity further along
    await page.goto("./?t=2025-01-01T00:00:00Z&cam=499,30000,0,10");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute(
      "data-traverse",
      /^Mars Pathfinder and Sojourner:80,Spirit:\d+,Opportunity:\d+,Curiosity:\d+,Perseverance:\d+,Zhurong:\d+$/,
    );
    const later = Number((await canvas.getAttribute("data-traverse"))!.match(/Curiosity:(\d+)/)![1]);
    expect(later).toBeGreaterThan(early);
    // T-172: Zhurong's published traverse is its first 60 sols (Ding et al. 2022)
    await choose(page, "zhurong", "Zhurong");
    await expect(page.locator("[data-driven]")).toContainText(/^451 m by sol 60, the latest published waypoint/);
  });

  // T-215 (VN-INF-012): Mars local time at a Mars site, from the Mars24 algorithm
  test("VN-INF-012: Curiosity's panel gives Mars local time and the season", async ({ page }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z&cam=499,30000,0,10&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await choose(page, "curiosity", "Curiosity");
    await expect(page.locator("[data-lmst]")).toContainText(/^\d\d:\d\d:\d\d/);
    await expect(page.locator("[data-ltst]")).toContainText(/^\d\d:\d\d:\d\d/);
    await expect(page.locator("[data-mars-season]")).toContainText(/^Ls \d+\.\d°, northern \w+ \(southern \w+\)/);
  });

  test("VN-EXT-031: on Mars, Sojourner is 59 m along its way on sol 41 (T-193)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // landing 1997-07-04 16:57 UT; the rover camera index dates each position by its image
    await page.goto("./?t=1997-08-15T00:00:00Z&cam=499,30000,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // 55 of its 80 positions are behind it; no other rover has landed
    await expect(canvas).toHaveAttribute("data-traverse", "Mars Pathfinder and Sojourner:55");
    await choose(page, "sojourner", "Mars Pathfinder and Sojourner");
    await expect(page.locator("[data-driven]")).toContainText(/^59 m by sol 41\./);
    await expect(page.locator("[data-driven]")).toContainText(/dead-reckoned/);
  });

  test("VN-EXT-031: on the Moon, the Apollo 17 rover stands at station 2 during the second EVA", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // landing 1972-12-11 19:54:58 UTC; station 2 from 140:01:30 to 141:07:25 GET (29.66 to 30.76 h after landing)
    await page.goto("./?t=1972-12-13T02:00:00Z&cam=301,8000,0,20");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // deployed, EVA 1 (six points), then the LM, the SEP site and station 2: eleven points behind it; Apollo 15's and
    // 16's traverses (T-174, T-175) are long over, every point behind them
    await expect(canvas).toHaveAttribute(
      "data-traverse",
      "Luna 17 and Lunokhod 1:842,Apollo 15:54,Apollo 16:101,Apollo 17:11",
    );
    await choose(page, "apollo 17", "Apollo 17");
    // 2.530 km on EVA 1 and 8.224 km to station 2 (Haase et al. 2019)
    await expect(page.locator("[data-driven]")).toContainText(/^10\.75 km by 30\.1 h after landing\./);
    await expect(page.locator("[data-driven]")).toContainText(/arrival and departure at each stop/);
  });

  test("VN-EXT-031: on the Moon, the Apollo 16 rover stands at station 4 (Crown) during the second EVA", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // landing 1972-04-21 02:23:35 UTC; station 4 from 144:07:26 to 145:05:16 GET (39.63 to 40.61 h after landing)
    await page.goto("./?t=1972-04-22T18:29:35Z&cam=301,8000,0,20");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // traverse I (21 readouts with a place) and traverse II up to the arrival at Crown: 46 points behind it
    await expect(canvas).toHaveAttribute("data-traverse", "Luna 17 and Lunokhod 1:842,Apollo 15:54,Apollo 16:46");
    await choose(page, "apollo 16", "Apollo 16");
    // 4.2 km on traverse I (odometer, TN D-7469 Table 8), then the way to Crown on the readouts
    await expect(page.locator("[data-driven]")).toContainText(/^9\.23 km by 40\.1 h after landing\./);
    await expect(page.locator("[data-driven]")).toContainText(/navigation system's bearing and range readouts/);
  });

  test("VN-EXT-031: on the Moon, Lunokhod 2 is parked for its third lunar night east of the Tangled Hills", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // landing 1973-01-15 23:35 UT (NSSDCA); third night 22 Mar to 8 Apr 1973 (Karachevtseva et al. 2017, Table 6)
    await page.goto("./?t=1973-04-01T00:00:00Z&cam=301,8000,0,20");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // the Apollo LRVs are long done; Lunokhod 2 has reached the third night's place (23 of its 35 dated places)
    await expect(canvas).toHaveAttribute(
      "data-traverse",
      "Luna 17 and Lunokhod 1:842,Apollo 15:54,Apollo 16:101,Apollo 17:32,Luna 21 and Lunokhod 2:23",
    );
    await choose(page, "lunokhod 2", "Luna 21 and Lunokhod 2");
    // Table 4: 1299 + 10,034 + 17,622 = 28,955 m in the first three lunar days (shown to two decimals)
    await expect(page.locator("[data-driven]")).toContainText(/^28\.9[56] km by day 75 after landing\./);
    await expect(page.locator("[data-driven]")).toContainText(/dated to the calendar day/);
  });
  test("VN-EXT-031: on the Moon, Lunokhod 1 spends its third lunar night just north of the Luna 17 lander", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // third lunar day 7-21 Jan 1971, back at the lander on 18 Jan (astronaut.ru); LROC's stop 3 on the traced path
    await page.goto("./?t=1971-01-25T00:00:00Z&cam=301,8000,0,20");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-traverse", "Luna 17 and Lunokhod 1:298");
    await choose(page, "lunokhod 1", "Luna 17 and Lunokhod 1");
    // stop 3 lies 3361 m along the path LROC traced (the odometer had 3655 m)
    await expect(page.locator("[data-driven]")).toContainText(/^3\.36 km by day 68 after landing\./);
    await expect(page.locator("[data-driven]")).toContainText(/each lunar day's drive is spread evenly/);
  });

  test("VN-EXT-031: on the Moon's far side, Yutu-2 stands where LRO found it on 24 December 2019", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./?t=2019-12-24T12:00:00Z&cam=301,8000,0,-60");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // every earlier Moon rover is done; Yutu-2 has reached the sighting on NAC image M1331814485
    await expect(canvas).toHaveAttribute("data-traverse", /,Chang'e 4 and Yutu-2:174$/);
    await choose(page, "yutu-2", "Chang'e 4 and Yutu-2");
    await expect(page.locator("[data-driven]")).toContainText(/^328 m by day 355 after landing\./);
    await expect(page.locator("[data-driven]")).toContainText(/where LRO images found the rover/);
  });
});
