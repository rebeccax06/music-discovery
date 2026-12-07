import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { startTarget } from "./target.ts";

/**
 * The journeys from the product brief, driven through the real interface in a real browser against
 * a real database. Nothing here calls the API or the database directly.
 *
 * "No page refresh" is part of what is checked: a page is reloaded only where a step says it is
 * checking persistence. Everything else must appear as a result of the action itself or of ordinary
 * navigation inside the app.
 */
const run = crypto.randomUUID().slice(0, 6);
const alexName = `alex-${run}`;
const danielName = `daniel-${run}`;
const password = "music is subjective";
const WAIT = Number(process.env.E2E_WAIT ?? 15_000);
const shots = process.env.E2E_SCREENSHOTS;

let target: Awaited<ReturnType<typeof startTarget>>;
let browser: Browser;
let alexContext: BrowserContext;
let danielContext: BrowserContext;
let strangerContext: BrowserContext;
let alex: Page;
let daniel: Page;
let wordLink = "";

async function visible(locator: Locator) {
  await locator.first().waitFor({ state: "visible", timeout: WAIT });
}

async function gone(locator: Locator) {
  await locator.first().waitFor({ state: "detached", timeout: WAIT });
}

async function snap(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

async function createAccount(scope: Page | Locator, username: string) {
  await scope.getByRole("button", { name: "Create an account" }).click();
  await scope.getByLabel("Username").fill(username);
  await scope.getByLabel("Password").fill(password);
  await scope.getByRole("button", { name: "Create account" }).click();
}

const song = (scope: Page | Locator, title: string) => scope.locator(".picker .song").filter({ hasText: title });
const example = (page: Page, title: string) => page.locator(".word-page .examples > .example").filter({ hasText: title });
const chip = (scope: Locator, label: string) => scope.getByRole("button", { name: label, exact: true });
const listeningNote = (scope: Locator, word: string) =>
  scope.getByLabel(`Describe in your own words why this song fits the word “${word}” optional`, { exact: true });
const nav = (page: Page, name: string | RegExp) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name });
const shareDialog = (page: Page) => page.getByRole("dialog", { name: /^Share / });

beforeAll(async () => {
  target = await startTarget();
  browser = await chromium.launch({ channel: process.env.E2E_BROWSER ?? "chrome" });
  alexContext = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  danielContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  strangerContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  for (const context of [alexContext, danielContext, strangerContext]) context.setDefaultTimeout(WAIT);
  alex = await alexContext.newPage();
  daniel = await danielContext.newPage();
  console.log(`Browser journeys against ${target.url}${target.deployed ? " (deployed)" : " (started for this run)"}`);
});

afterAll(async () => {
  // A page still playing audio can hold the browser open; never let cleanup hang the run.
  const within = (work: Promise<unknown> | undefined) => Promise.race([work, Bun.sleep(10_000)]);
  await within(browser?.close());
  await within(target?.stop());
});

describe("Journey A: build a word from music", () => {
  test("a new person picks a word with one tap and lands on it with the song library open", async () => {
    await alex.goto(target.url);
    await snap(alex, "a1-welcome");
    await createAccount(alex, alexName);
    await visible(alex.getByRole("heading", { name: "Choose a word" }));
    await snap(alex, "a2-choose-word");

    await alex.getByRole("button", { name: "Dreamy", exact: true }).click();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
    expect(new URL(alex.url()).searchParams.get("word")).toBe("dreamy");
    await alex.getByLabel("Change record color").fill("#45a68b");
    await visible(alex.locator('.focus-disc[data-word-color="#45a68b"] .sleeve-disc'));
    await visible(alex.getByText("Private", { exact: true }));
    const description = alex.getByRole("region", { name: "What this word means to you" });
    expect(await description.innerText()).toBe("Edit description");
    await visible(alex.getByRole("heading", { name: "Add a song to Dreamy" }));
    await visible(alex.getByLabel("Paste a SoundCloud track link"));
    expect(await alex.getByText("Add a song that sounds dreamy to you.").count()).toBe(0);

    const helpButton = alex.getByRole("button", { name: "Help with this word page" });
    const help = alex.getByRole("tooltip").filter({ hasText: "Use this page to add songs" });
    expect(await help.isVisible()).toBe(false);
    await helpButton.hover();
    await visible(help);
    await alex.mouse.move(0, 0);
    expect(await help.isVisible()).toBe(false);
    await alex.getByRole("button", { name: "← All words" }).focus();
    await alex.keyboard.press("Tab");
    expect(await helpButton.evaluate(button => button === document.activeElement)).toBe(true);
    await visible(help);
    await alex.keyboard.press("Escape");
    expect(await help.isVisible()).toBe(false);

    await alex.getByRole("button", { name: "Share…" }).click();
    const panel = shareDialog(alex);
    await visible(panel.getByRole("group", { name: "Who can open Dreamy" }));
    expect(await panel.getByText("Add a song first, so there is something to hear.").count()).toBe(0);
    await panel.getByRole("button", { name: "Done" }).click();
  });

  test("the official SoundCloud player loads the chosen catalog track", async () => {
    const row = song(alex, "Chill Day");
    await row.getByRole("button", { name: "Play Chill Day by LAKEY INSPIRED" }).click();
    const frame = row.locator("iframe");
    await visible(frame);
    const source = new URL((await frame.getAttribute("src"))!);
    expect(source.origin).toBe("https://w.soundcloud.com");
    expect(source.searchParams.get("url")).toBe("https://api.soundcloud.com/tracks/296089690");
    expect(await frame.getAttribute("title")).toBe("SoundCloud player: Chill Day by LAKEY INSPIRED");

    // Depends on SoundCloud answering from wherever this runs. Required unless E2E_OFFLINE is set.
    const ready = await row.locator('.track[data-player="ready"]').waitFor({ timeout: 20_000 }).then(() => true, () => false);
    console.log(`SoundCloud player reported READY for Chill Day: ${ready ? "yes" : "no"}`);
    if (!process.env.E2E_OFFLINE) {
      expect(ready).toBe(true);
      // When sound is flowing, the stall hint never appears.
      await alex.waitForTimeout(9_000);
      expect(await row.getByText("Not playing?").count()).toBe(0);
    }
  });

  test("picking what you hear adds the song privately and writes the draft, which follows the next song", async () => {
    const first = song(alex, "Chill Day");
    await first.getByRole("button", { name: "Choose Chill Day" }).click();
    // The song starts with what a listener is likely to hear, one from each group, and any can be changed.
    await visible(first.getByText("Picked to start, change any"));
    for (const label of ["no vocals", "steady groove", "lo-fi texture", "calm mood"]) {
      expect(await chip(first, label).getAttribute("aria-pressed")).toBe("true");
    }
    await visible(first.getByText("4 of 5"));
    await chip(first, "calm mood").click();
    await gone(first.getByText("Picked to start, change any"));
    await chip(first, "calm mood").click();
    await visible(first.getByText("Picked to start, change any"));
    await first.getByRole("button", { name: "Clear", exact: true }).click();
    await visible(first.getByText("0 of 5"));
    const picker = chip(first, "airy vocals");
    const note = listeningNote(first, "Dreamy");
    await visible(first.getByText("Hover over a tag for a more detailed description of what it means."));
    await note.focus();
    await picker.hover();
    const tip = first.getByRole("tooltip").filter({ hasText: "Light or breathy singing" });
    await visible(tip);
    expect(await picker.getAttribute("aria-pressed")).toBe("false");
    await alex.keyboard.press("Escape");
    expect(await tip.isVisible()).toBe(false);
    await alex.mouse.move(0, 0);
    await chip(first, "close vocals").focus();
    await alex.keyboard.press("Shift+Tab");
    expect(await picker.evaluate(button => button === document.activeElement)).toBe(true);
    await visible(tip);
    await alex.keyboard.press("Escape");
    expect(await tip.isVisible()).toBe(false);
    await alex.keyboard.press("Space");
    expect(await picker.getAttribute("aria-pressed")).toBe("true");
    await chip(first, "soft drums").click();
    await visible(first.getByText("2 of 5"));
    await note.fill("The singer sounds like they’re whispering.");
    await snap(alex, "a3-picking-qualities");
    await first.getByRole("button", { name: "Add to Dreamy" }).click();

    await visible(example(alex, "Chill Day").getByText("Only you"));
    await visible(alex.getByText("For you, “Dreamy” means airy vocals and soft drums."));
    await visible(alex.getByRole("button", { name: "Edit description" }));
    expect(await alex.getByText("Draft from the qualities you picked.").count()).toBe(0);
    await visible(song(alex, "Chill Day").getByText("Added"));

    const second = song(alex, "Blue Boi");
    await second.getByRole("button", { name: "Choose Blue Boi" }).click();
    await second.getByRole("button", { name: "Clear", exact: true }).click();
    await chip(second, "airy vocals").click();
    await chip(second, "layered synths").click();
    await second.getByRole("button", { name: "Add to Dreamy" }).click();
    await visible(example(alex, "Blue Boi"));
    await visible(alex.getByText("For you, “Dreamy” often means airy vocals, with soft drums or layered synths."));
  });

  test("a save that fails says so and keeps everything the person picked and wrote", async () => {
    const row = song(alex, "Arcade");
    await row.getByRole("button", { name: "Choose Arcade" }).click();
    await row.getByRole("button", { name: "Clear", exact: true }).click();
    await chip(row, "heavy drums").click();
    await listeningNote(row, "Dreamy").fill("The drop.");

    await alexContext.route("**/api/wall/examples/add", route => route.abort());
    await row.getByRole("button", { name: "Add to Dreamy" }).click();
    await visible(row.getByRole("alert").filter({ hasText: "Could not reach Sound It Out" }));
    expect(await chip(row, "heavy drums").getAttribute("aria-pressed")).toBe("true");
    expect(await listeningNote(row, "Dreamy").inputValue()).toBe("The drop.");
    expect(await example(alex, "Arcade").count()).toBe(0);
    await snap(alex, "a4-save-failed");

    await alexContext.unroute("**/api/wall/examples/add");
    await row.getByRole("button", { name: "Add to Dreamy" }).click();
    await visible(example(alex, "Arcade").getByText("The drop."));
    await alex.getByRole("button", { name: "Done" }).click();
    await snap(alex, "a5-word-with-songs");
  });

  test("a word the person already has is offered, not created twice", async () => {
    await alex.getByRole("button", { name: "← All words" }).click();
    await visible(alex.getByRole("heading", { name: "Your Sound Wall" }));
    await visible(alex.getByRole("button", { name: "Dreamy, 3 songs · Private" }));
    await snap(alex, "a6-wall");
    await alex.getByRole("button", { name: "Add word" }).click();
    expect(await alex.getByRole("button", { name: "Dreamy", exact: true }).count()).toBe(0);
    await alex.getByLabel("Or your own word").fill("  dreamy ");
    await visible(alex.getByText("You already have"));
    expect(await alex.locator("form").getByRole("button", { name: "Add word" }).isDisabled()).toBe(true);
    await alex.getByRole("status").getByRole("button", { name: "Dreamy" }).click();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
    expect(await example(alex, "").count()).toBe(3);
  });

  test("editing a private song note keeps it private and saves it across a reload", async () => {
    const card = example(alex, "Blue Boi");
    await card.getByRole("button", { name: "Edit note and tags" }).click();
    await listeningNote(card, "Dreamy").fill("The opening notes trail off gently.");
    await card.getByRole("button", { name: "Save", exact: true }).click();
    await visible(card.getByText("The opening notes trail off gently."));
    await visible(card.getByText("Only you"));
    await alex.reload();
    await visible(card.getByText("The opening notes trail off gently."));
    await visible(card.getByText("Only you"));
  });

  test("sharing with friends shows exactly what friends and everyone else will see", async () => {
    const trigger = alex.getByRole("button", { name: "Share…" });
    const panel = shareDialog(alex);
    await trigger.press("Enter");
    await visible(panel);
    const done = panel.getByRole("button", { name: "Done" });
    expect(await done.evaluate(button => button === document.activeElement)).toBe(true);
    await alex.keyboard.press("Tab");
    expect(await panel.evaluate(dialog => dialog.contains(document.activeElement))).toBe(true);
    await alex.keyboard.press("Escape");
    await gone(panel);
    expect(await trigger.evaluate(button => button === document.activeElement)).toBe(true);
    await trigger.click();

    // Each choice is one line; what it means is a tip on hover, and its description for screen readers.
    expect(await panel.locator(".audience-choice").filter({ hasText: "Your friends" }).innerText()).toBe("Your friends");
    await panel.locator(".audience-choice").filter({ hasText: "Anyone with the link" }).hover();
    await visible(panel.getByRole("tooltip").filter({ hasText: "Anyone can open it, without an account." }));
    expect(await panel.getByLabel(/Anyone with the link/).getAttribute("aria-describedby")).toBeTruthy();
    await alex.mouse.move(0, 0);

    await panel.getByLabel(/Your friends/).check();
    await visible(panel.getByText("Friends would see only the word."));
    await panel.getByRole("button", { name: "Cancel" }).click();
    // Cancelling leaves the word, and the choice shown, as they were.
    expect(await panel.getByLabel(/Only you/).isChecked()).toBe(true);
    expect(await panel.getByLabel(/Your friends/).isChecked()).toBe(false);

    await panel.getByRole("checkbox", { name: "Chill Day by LAKEY INSPIRED" }).check();
    await visible(example(alex, "Chill Day").getByText("Shared"));
    await alex.getByLabel(/Your friends/).check();
    await visible(alex.getByText("Shared with friends · 1 of 3 songs shown"));
    await visible(panel.getByRole("status").filter({ hasText: "Your friends can open “Dreamy”." }));
    // The preview is named from what the server returns: only friends can open it. It opens on a press.
    await visible(panel.getByRole("heading", { name: "What your friends see" }));
    const preview = panel.locator(".preview");
    expect(await preview.isVisible()).toBe(false);
    await panel.getByRole("button", { name: "What your friends see" }).click();
    await visible(preview.getByText(`For ${alexName}, “Dreamy” means airy vocals and soft drums.`));
    await visible(preview.getByText("Chill Day"));
    await visible(preview.getByText("The singer sounds like they’re whispering."));
    expect(await preview.getByText("Blue Boi").count()).toBe(0);
    expect(await preview.getByText("The drop.").count()).toBe(0);
    await snap(alex, "a7-share-with-friends");

    wordLink = await alex.getByLabel("Link to this word").inputValue();
    expect(wordLink).toBe(`${target.url}/?wall=${alexName}&word=dreamy`);
  });

  test("a failed attempt to hide a shared song leaves the checkbox honest and can be retried", async () => {
    const panel = shareDialog(alex);
    const setting = panel.getByRole("checkbox", { name: "Chill Day by LAKEY INSPIRED" });
    const endpoint = "**/api/wall/examples/visibility";
    await alexContext.route(endpoint, route => route.abort(), { times: 1 });

    await setting.click();
    await visible(panel.getByRole("alert").filter({ hasText: "Could not reach Sound It Out" }));
    expect(await setting.isChecked()).toBe(true);
    await visible(panel.locator(".preview").getByText("Chill Day"));

    await setting.click();
    await visible(example(alex, "Chill Day").getByText("Only you"));
    expect(await setting.isChecked()).toBe(false);
    await gone(panel.locator(".preview").getByText("Chill Day"));
    await setting.click();
    await visible(example(alex, "Chill Day").getByText("Shared"));
    await visible(panel.locator(".preview").getByText("Chill Day"));
  });

  test("sharing yields to sign-in and reopens after an ended session", async () => {
    const panel = shareDialog(alex);
    const songSetting = panel.getByRole("checkbox", { name: "Chill Day by LAKEY INSPIRED" });
    await alexContext.clearCookies();
    await songSetting.click();

    const recovery = alex.getByRole("region", { name: "Sign in again" });
    await visible(recovery);
    expect(await panel.isVisible()).toBe(false);
    await alex.waitForFunction(() => document.activeElement?.closest(".session-ended") !== null);
    await recovery.getByLabel("Username").fill(alexName);
    await recovery.getByLabel("Password").fill(password);
    await recovery.getByRole("button", { name: "Sign in" }).click();

    await visible(panel);
    expect(await songSetting.isChecked()).toBe(true);
    await visible(panel.getByRole("status").filter({ hasText: "You’re signed in again." }));
    await panel.getByRole("button", { name: "Done" }).click();
    await gone(panel);
  });

  test("narrowing a public word to friends protects the songs before sharing them", async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    context.setDefaultTimeout(WAIT);
    const owner = await context.newPage();
    const visitor = await strangerContext.newPage();
    const username = `audience-${run}`;
    const note = "A note intended for friends.";
    try {
      await owner.goto(target.url);
      await createAccount(owner, username);
      await owner.getByLabel("Or your own word").fill("Lush");
      await owner.locator("form").getByRole("button", { name: "Add word", exact: true }).click();
      const helpButton = owner.getByRole("button", { name: "Help with this word page" });
      const help = owner.getByRole("tooltip").filter({ hasText: "Share your word with friends" });
      await helpButton.tap();
      await visible(help);
      await helpButton.tap();
      expect(await help.isVisible()).toBe(false);
      const track = song(owner, "Chill Day");
      await track.getByRole("button", { name: "Choose Chill Day" }).click();
      await visible(track.getByText("Tap a tag to select it and see what it means."));
      const tag = chip(track, "distorted guitars");
      const tip = track.getByRole("tooltip").filter({ hasText: "The guitars sound fuzzy, gritty, or crunchy." });
      await tag.tap();
      await visible(tip);
      expect(await tag.getAttribute("aria-pressed")).toBe("true");
      await tag.tap();
      expect(await tag.getAttribute("aria-pressed")).toBe("false");
      const noteField = listeningNote(track, "Lush");
      await noteField.tap();
      expect(await tip.isVisible()).toBe(false);
      await noteField.fill(note);
      await track.getByRole("button", { name: "Add to Lush" }).click();
      await visible(example(owner, "Chill Day").getByText("Only you"));

      await owner.getByRole("button", { name: "Share…" }).click();
      const panel = shareDialog(owner);
      const fits = await panel.evaluate(dialog => {
        const { left, right, top, bottom } = dialog.getBoundingClientRect();
        return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
      });
      expect(fits).toBe(true);
      await panel.getByLabel(/Anyone with the link/).check();
      await panel.getByRole("button", { name: "Share only the word" }).click();
      await visible(owner.getByText("Public · 0 of 1 song shown"));
      const link = await panel.getByLabel("Link to this word").inputValue();

      await context.route("**/api/wall/visibility", route => route.abort(), { times: 1 });
      await panel.getByLabel(/Your friends/).check();
      await panel.getByRole("button", { name: "Show the song too" }).click();
      await visible(panel.getByRole("alert").filter({ hasText: "Could not reach Sound It Out" }));
      await visitor.goto(link);
      await visible(visitor.getByRole("heading", { name: `${username}’s Lush`, level: 1 }));
      expect(await visitor.getByText(note).count()).toBe(0);
      expect(await panel.getByRole("checkbox").isChecked()).toBe(false);

      await panel.getByLabel(/Your friends/).check();
      await panel.getByRole("button", { name: "Show the song too" }).click();
      await visible(owner.getByText("Shared with friends · 1 of 1 song shown"));
      await visible(panel.getByRole("status").filter({ hasText: "Your friends can open “Lush” and listen to its songs." }));
      await visitor.reload();
      await visible(visitor.getByText(`If ${username} shared it with friends, sign in to see it.`));
      expect(await visitor.getByText(note).count()).toBe(0);
    } finally {
      await visitor.close();
      await context.close();
    }
  });

  test("the owner's own words replace the draft, and changing songs never touches them", async () => {
    await alex.getByRole("button", { name: "Edit description" }).click();
    const editor = alex.getByLabel("What Dreamy means to you");
    expect(await editor.inputValue()).toBe("For you, “Dreamy” often means airy vocals, with soft drums, heavy drums or layered synths.");
    await editor.fill("Like hearing a party from the next room.");
    await alex.getByRole("button", { name: "Save description" }).click();
    await visible(alex.locator(".description .definition", { hasText: "Like hearing a party from the next room." }));

    const card = example(alex, "Blue Boi");
    await card.getByRole("button", { name: "Remove this song" }).click();
    await visible(card.getByText("Remove this song from Dreamy? Your note and picked qualities will be deleted."));
    await card.getByRole("button", { name: "Remove song" }).click();
    await gone(example(alex, "Blue Boi"));
    await visible(alex.locator(".description .definition", { hasText: "Like hearing a party from the next room." }));
    await alex.getByRole("button", { name: "Share…" }).click();
    await shareDialog(alex).getByRole("button", { name: "What your friends see" }).click();
    await visible(alex.locator(".preview .definition", { hasText: "Like hearing a party from the next room." }));
    await shareDialog(alex).getByRole("button", { name: "Done" }).click();
  });
});

describe("Journey B: become friends and suggest a song", () => {
  test("a friends' word is closed to someone who is not a friend, and says how to get in without revealing it", async () => {
    await daniel.goto(wordLink);
    await visible(daniel.getByRole("heading", { name: `${alexName}’s Sound Wall`, level: 1 }));
    await visible(daniel.getByText(`If ${alexName} shared it with friends, sign in to see it.`));
    expect(await daniel.locator("main").innerText()).not.toContain("Like hearing a party");
    await snap(daniel, "b1-closed-signed-out");
  });

  test("signing in on the wall keeps the visitor there and offers to add the owner as a friend", async () => {
    await daniel.getByRole("button", { name: "Sign in or create an account" }).click();
    await createAccount(daniel.locator(".visitor-invite"), danielName);
    await visible(daniel.getByRole("button", { name: `Add ${alexName} as a friend` }));
    expect(new URL(daniel.url()).searchParams.get("wall")).toBe(alexName);
    await visible(daniel.getByText(`If ${alexName} shared it with friends, it appears once you are friends.`));
    await daniel.getByRole("button", { name: `Add ${alexName} as a friend` }).click();
    await visible(daniel.getByText(`Friend request sent. When ${alexName} accepts, you’ll see the words they share with friends.`));
    await snap(daniel, "b2-request-sent");
  });

  test("the owner sees the request waiting and accepts it from the Friends page", async () => {
    await nav(alex, /Friends/).click();
    await visible(alex.getByRole("heading", { name: "Friends", level: 1 }));
    const requests = alex.locator(".requests");
    await visible(requests.locator(".person-name").getByText(danielName));
    await snap(alex, "b3-request-waiting");

    // Asking someone who already asked points to their request instead of failing.
    await alex.getByLabel("Add a friend by username").fill(danielName.toUpperCase());
    await alex.getByRole("button", { name: "Send request" }).click();
    await visible(alex.getByText(`${danielName} already asked you. Answer their request above.`));
    expect(await alex.getByRole("button", { name: `Accept ${danielName}` }).count()).toBe(1);
    await alex.waitForFunction(() => document.activeElement?.closest(".requests .person") !== null);

    await requests.getByRole("button", { name: `Accept ${danielName}` }).click();
    await gone(alex.locator(".requests"));
    await gone(alex.getByText("already asked you"));
    await visible(alex.locator(".friend-card").getByRole("heading", { name: danielName }));
  });

  test("the visitor still on the owner's wall sees the word they followed open once they are friends, without reloading", async () => {
    // The visitor arrived by the word's link, which said it would appear once they were friends. The
    // app checks the circle in the background every ten seconds while the tab is in view.
    await daniel.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }).waitFor({ timeout: Math.max(WAIT, 15_000) });
    await visible(daniel.getByText("Like hearing a party from the next room."));
    const address = new URL(daniel.url()).searchParams;
    expect([address.get("wall"), address.get("word")]).toEqual([alexName, "dreamy"]);
  });

  test("once friends, the visitor finds the word among their friends' words and opens it", async () => {
    await nav(daniel, /Friends/).click();
    const card = daniel.locator(".friend-card").filter({ hasText: alexName });
    await visible(card.getByRole("button", { name: /Dreamy/ }));
    await visible(card.getByRole("button", { name: /Dreamy/ }).getByText("1 song", { exact: true }));
    await visible(card.getByRole("button", { name: /Dreamy/ }).getByText("Friends", { exact: true }));
    expect(await daniel.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(await daniel.evaluate(() => window.innerWidth));
    await visible(daniel.locator(".your-name").getByText(danielName, { exact: true }));
    // Explanations wait for a hover: the page itself carries no paragraph of instructions.
    expect(await daniel.locator(".friends-page .lead, .friends-page .field-hint").count()).toBe(0);
    await daniel.getByRole("button", { name: "About friends" }).hover();
    await visible(daniel.getByRole("tooltip").filter({ hasText: "Friends can open the words you share with friends" }));
    await daniel.mouse.move(0, 0);
    await gone(daniel.getByRole("tooltip").filter({ hasText: "Friends can open the words you share with friends" }));
    await daniel.getByLabel("Add a friend by username").fill(alexName);
    await daniel.getByRole("button", { name: "Send request" }).click();
    await visible(daniel.locator(".add-friend-form").getByRole("alert").filter({ hasText: `You and ${alexName} are already friends.` }));
    await daniel.getByLabel("Add a friend by username").fill("");
    await gone(daniel.locator(".add-friend-form .error"));
    await snap(daniel, "b4-friends-page");
    await card.getByRole("button", { name: /Dreamy/ }).click();

    await visible(daniel.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }));
    await visible(daniel.getByText("Like hearing a party from the next room."));
    const songs = daniel.locator(".shared-word .example");
    expect(await songs.count()).toBe(1);
    await visible(songs.getByText("Chill Day"));
    await visible(songs.getByText("airy vocals"));
    await visible(songs.getByText("Listening note"));
    await visible(songs.getByText("The singer sounds like they’re whispering."));
    const text = await daniel.locator("main").innerText();
    expect(text).not.toContain("Arcade");
    expect(text).not.toContain("The drop.");
    expect(text).not.toContain("Only you");
    for (const control of ["Add a song", "Share…", "Rename", "Remove word", "Edit description", "Help with this word page"]) {
      expect(await daniel.getByRole("button", { name: control }).count()).toBe(0);
    }
    const overflow = await daniel.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a suggestion is confirmed as a suggestion, listed as waiting, and can be withdrawn until reviewed", async () => {
    await daniel.getByRole("button", { name: "Suggest a song" }).click();
    await visible(daniel.getByRole("heading", { name: `Suggest a song for ${alexName}’s Dreamy` }));
    await visible(song(daniel, "Chill Day").getByText("Already on this word"));
    expect(await song(daniel, "Chill Day").getByRole("button", { name: /Choose/ }).count()).toBe(0);

    const row = song(daniel, "Warm Nights");
    await row.getByRole("button", { name: "Choose Warm Nights" }).click();
    expect(await row.getByText("What do you hear?").count()).toBe(0);
    await row.getByLabel("Why this song?").fill("Soft and far away.");
    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(daniel.getByText(`Sent to ${alexName} · it’s a suggestion until ${alexName} adds it`));

    const sent = daniel.locator(".word-page .suggestion");
    await visible(sent.filter({ hasText: "Warm Nights" }).getByText(`Waiting for ${alexName}`));
    await visible(song(daniel, "Warm Nights").getByText("You suggested this"));
    expect(await daniel.locator(".shared-word .example").count()).toBe(1);

    const extra = song(daniel, "Days Like These");
    await extra.getByRole("button", { name: "Choose Days Like These" }).click();
    await extra.getByRole("button", { name: "Send suggestion" }).click();
    const withdrawn = sent.filter({ hasText: "Days Like These" });
    await visible(withdrawn);
    await withdrawn.getByRole("button", { name: "Withdraw this suggestion" }).click();
    await gone(withdrawn);
    expect(await sent.count()).toBe(1);
    await snap(daniel, "b5-suggestion-sent");
  });

  test("a friend can suggest from the Friends page in a small popup, and follow and withdraw it there", async () => {
    await nav(daniel, /Friends/).click();
    const card = daniel.locator(".friend-card").filter({ hasText: alexName });
    const trigger = card.getByRole("button", { name: `Suggest a song to ${alexName}` });
    await trigger.click();
    const popup = daniel.getByRole("dialog", { name: `Suggest a song to ${alexName}` });
    await visible(popup);
    await visible(popup.getByRole("radio", { name: "Dreamy" }));
    await visible(popup.locator(".suggest-meaning").getByText("Like hearing a party from the next room."));
    await visible(song(popup, "Chill Day").getByText("Already on this word"));
    await visible(song(popup, "Warm Nights").getByText("You suggested this"));
    await snap(daniel, "b6-suggest-popup");

    const row = song(popup, "In My Dreams");
    await row.getByRole("button", { name: "Choose In My Dreams" }).click();
    await row.getByLabel("Why this song?").fill("Hazy.");
    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(daniel.getByText(`Sent to ${alexName} for Dreamy`));
    await gone(popup);
    expect(await trigger.evaluate(button => button === document.activeElement)).toBe(true);

    const followed = daniel.locator(".friends-page .inbox.is-by-you .suggestion").filter({ hasText: "In My Dreams" });
    await visible(followed.getByRole("button", { name: "Waiting", exact: true }));
    await followed.getByRole("button", { name: "Withdraw this suggestion" }).click();
    await gone(followed);

    await trigger.click();
    await visible(popup);
    await daniel.keyboard.press("Escape");
    await gone(popup);
  });
});

describe("Journey C: review and accept a suggestion", () => {
  test("the owner finds the suggestion on their wall, apart from their songs", async () => {
    await nav(alex, "Your wall").click();
    await visible(alex.getByRole("button", { name: "Dreamy, 2 songs · Friends · 1 suggestion to review" }));
    // The album wears a yellow bubble with the count.
    await visible(alex.locator(".sleeve").filter({ hasText: "Dreamy" }).locator(".badge").filter({ hasText: "1" }));
    await alex.getByRole("button", { name: /^Dreamy,/ }).click();

    const queue = alex.locator(".suggestions");
    await visible(queue.getByText("1 to review"));
    await visible(queue.getByText(`Suggested by ${danielName}`));
    await visible(queue.getByText("“Soft and far away.”"));
    await visible(queue.getByText("Only you can see your reviews."));
    expect(await example(alex, "Warm Nights").count()).toBe(0);
    expect(await queue.getByText("Days Like These").count()).toBe(0);
    await snap(alex, "c1-review-queue");
  });

  test("a match is saved privately, and adding it to the examples is a separate step that starts private", async () => {
    const card = alex.locator(".suggestion").filter({ hasText: "Warm Nights" });
    expect(await card.getByRole("button", { name: "Add to examples" }).count()).toBe(0);
    await card.getByRole("button", { name: /Match/ }).click();
    await card.getByLabel("A note to yourself about why").fill("The reverb is exactly it.");
    await card.getByRole("button", { name: "Save review" }).click();
    await visible(alex.getByText("Review saved · only you can see it"));
    await visible(alex.locator(".suggestions").getByText("all reviewed"));
    expect(await example(alex, "Warm Nights").count()).toBe(0);

    await card.getByRole("button", { name: "Add to examples" }).click();
    await visible(listeningNote(card, "Dreamy"));
    await chip(card, "lots of reverb").click();
    await card.getByRole("button", { name: "Add to Dreamy" }).click();
    await visible(example(alex, "Warm Nights").getByText("Only you"));
    await visible(example(alex, "Warm Nights").getByText("lots of reverb"));
    await visible(card.getByText("In your examples"));
    expect(await card.getByRole("button", { name: "Add to examples" }).count()).toBe(0);
    await visible(alex.getByText("Shared with friends · 1 of 3 songs shown"));
    await snap(alex, "c2-match-added");
  });

  test("the contributor learns it was reviewed but not how, and still sees only what the owner shared", async () => {
    await nav(daniel, /Friends/).click();
    // Once answered, it leaves the list of what is waiting and sits in the archive, closed until asked for.
    await visible(daniel.locator(".friends-page .inbox.is-by-you").getByText("Nothing waiting on friends."));
    expect(await daniel.locator(".friends-page .inbox .suggestion").filter({ hasText: "Warm Nights" }).count()).toBe(0);
    const archive = daniel.getByRole("button", { name: /^Archive/ });
    expect(await archive.getAttribute("aria-expanded")).toBe("false");
    expect(await daniel.locator("#archive-panel").isVisible()).toBe(false);
    await archive.click();
    expect(await archive.getAttribute("aria-expanded")).toBe("true");
    const followed = daniel.locator(".friends-page .friends-archive .is-by-you .archive-row").filter({ hasText: "Warm Nights" });
    const reviewed = followed.getByRole("button", { name: "Reviewed", exact: true });
    await visible(reviewed);
    // Tapping the status explains it, the same way hovering does.
    await reviewed.click();
    await visible(daniel.getByRole("tooltip").filter({ hasText: "What they thought stays private." }));
    await reviewed.click();
    await gone(daniel.getByRole("tooltip").filter({ hasText: "What they thought stays private." }));
    expect(await followed.getByRole("button", { name: /Withdraw/ }).count()).toBe(0);
    const text = await daniel.locator("main").innerText();
    expect(text).not.toContain("The reverb is exactly it.");
    expect(text).not.toContain("Match");
    await followed.getByRole("button", { name: `For ${alexName}’s Dreamy` }).click();
    await visible(daniel.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }));
    await visible(daniel.locator(".shared-word .example"));
    expect(await daniel.locator(".shared-word .example").count()).toBe(1);
  });

  test("once the owner shows the added song, the contributor sees it was added, and only then", async () => {
    await alex.getByRole("button", { name: "Share…" }).click();
    const panel = shareDialog(alex);
    const setting = panel.getByRole("checkbox", { name: "Warm Nights by LAKEY INSPIRED" });
    await setting.check();
    await visible(example(alex, "Warm Nights").getByText("Shared"));

    await nav(daniel, /Friends/).click();
    await daniel.getByRole("button", { name: /^Archive/ }).click();
    const followed = daniel.locator(".friends-page .friends-archive .is-by-you .archive-row").filter({ hasText: "Warm Nights" });
    await visible(followed.getByRole("button", { name: "Added", exact: true }));
    await followed.getByRole("button", { name: `For ${alexName}’s Dreamy` }).click();
    await visible(daniel.locator(".word-page .suggestion").filter({ hasText: "Warm Nights" }).getByText("Added to Dreamy", { exact: true }));
    await visible(daniel.getByText(`${alexName} added this song to Dreamy.`));
    expect(await daniel.locator("main").innerText()).not.toContain("The reverb is exactly it.");

    await setting.uncheck();
    await visible(example(alex, "Warm Nights").getByText("Only you"));
    await panel.getByRole("button", { name: "Done" }).click();
    await gone(panel);
  });

  test("everything is still there after both people reload", async () => {
    await alex.reload();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
    await visible(alex.locator(".description .definition", { hasText: "Like hearing a party from the next room." }));
    expect(await example(alex, "").count()).toBe(3);
    await visible(example(alex, "Chill Day").getByText("Shared"));
    await visible(alex.locator(".suggestion").filter({ hasText: "Warm Nights" }).getByText("In your examples"));

    await daniel.reload();
    await visible(daniel.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }));
    await visible(daniel.locator(".word-page .suggestion").filter({ hasText: "Warm Nights" }).getByText("Reviewed", { exact: true }));
  });

  test("a friend can send songs for any word or for a word, and the owner approves or denies each on the Friends page", async () => {
    await nav(daniel, /Friends/).click();
    const trigger = daniel.locator(".friend-card").filter({ hasText: alexName }).getByRole("button", { name: `Suggest a song to ${alexName}` });
    const popup = daniel.getByRole("dialog", { name: `Suggest a song to ${alexName}` });
    const sends: Array<[string, "Any word" | "Dreamy", string]> = [
      ["The Process", "Any word", "Not sure which word, but it's you."],
      ["Me 2 (Feat. Julian Avila)", "Any word", ""],
      ["Days Like These", "Dreamy", "Soft at the edges."],
      ["In My Dreams", "Dreamy", ""],
    ];
    for (const [title, chip, note] of sends) {
      await trigger.click();
      await popup.locator(".word-option").getByText(chip, { exact: true }).click();
      expect(await popup.getByRole("radio", { name: chip }).isChecked()).toBe(true);
      if (chip === "Any word") await visible(popup.getByText(`${alexName} decides which of their words it fits.`));
      const row = song(popup, title);
      await row.getByRole("button", { name: `Choose ${title}` }).click();
      if (note) await row.getByLabel("Why this song?").fill(note);
      await row.getByRole("button", { name: "Send suggestion" }).click();
      await visible(daniel.getByText(chip === "Any word" ? `Sent to ${alexName}` : `Sent to ${alexName} for Dreamy`, { exact: true }));
      await gone(popup);
    }
    await trigger.click();
    await popup.locator(".word-option").getByText("Any word", { exact: true }).click();
    await visible(song(popup, "The Process").getByText("You suggested this"));
    await daniel.keyboard.press("Escape");
    await gone(popup);
    const mine = (title: string) => daniel.locator(".friends-page .inbox.is-by-you .suggestion").filter({ hasText: title });
    const answeredForDaniel = (title: string) => daniel.locator(".friends-page .friends-archive .is-by-you .archive-row").filter({ hasText: title });
    await visible(mine("The Process").getByText(`For ${alexName}, any word`));
    await visible(mine("The Process").getByRole("button", { name: "Waiting", exact: true }));

    // Signing in somewhere that has not announced them yet says what arrived, once, and leads to it.
    const elsewhere = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    const later = await elsewhere.newPage();
    await later.goto(target.url);
    await later.getByLabel("Username").fill(alexName);
    await later.getByLabel("Password").fill(password);
    await later.getByRole("button", { name: "Sign in", exact: true }).click();
    await visible(later.getByText("4 new song suggestions"));
    await visible(later.locator(".sleeve").filter({ hasText: "Dreamy" }).locator(".badge").filter({ hasText: "2" }));
    await later.locator(".toast").getByRole("button", { name: "See them" }).click();
    await visible(later.getByRole("heading", { name: "Friends", level: 1 }));
    await later.reload();
    await visible(later.getByRole("heading", { name: "Friends", level: 1 }));
    await later.waitForTimeout(1500);
    expect(await later.getByText("new song suggestions").count()).toBe(0);
    await elsewhere.close();

    await nav(alex, /Friends/).click();
    const toYou = alex.locator(".friends-page .inbox.is-to-you");
    const sentToAlex = (title: string) => toYou.locator(".suggestion").filter({ hasText: title });
    const answeredByAlex = (title: string) => alex.locator(".friends-page .friends-archive .is-to-you .archive-row").filter({ hasText: title });
    await visible(sentToAlex("The Process").getByText(danielName));
    await visible(sentToAlex("The Process").getByText("“Not sure which word, but it's you.”"));
    await visible(sentToAlex("Days Like These").getByText("for your Dreamy"));
    for (const title of ["The Process", "Me 2", "Days Like These", "In My Dreams"]) {
      await visible(sentToAlex(title).getByRole("button", { name: "New", exact: true }));
    }
    await visible(alex.getByRole("navigation", { name: "Main" }).locator(".badge").filter({ hasText: "4" }));
    // The suggestion reviewed on the word page earlier is answered, so it is in the archive, with a way back to the word.
    expect(await sentToAlex("Warm Nights").count()).toBe(0);
    await alex.getByRole("button", { name: /^Archive/ }).click();
    await visible(answeredByAlex("Warm Nights").getByRole("button", { name: "Added", exact: true }));
    await visible(answeredByAlex("Warm Nights").getByRole("button", { name: "Open Dreamy" }));
    await snap(alex, "c4-sent-to-you");

    // Each answer takes the song off the list at once and files it in the archive, marked with the answer.
    // For any word: approve into the chosen word, or deny.
    expect(await sentToAlex("The Process").getByLabel("Word to add it to").inputValue()).not.toBe("");
    await sentToAlex("The Process").getByRole("button", { name: "Approve and add this song to the chosen word" }).click();
    await visible(alex.getByText("Added to Dreamy · only you can see it until you share it"));
    await gone(sentToAlex("The Process"));
    await visible(answeredByAlex("The Process").getByRole("button", { name: "Added", exact: true }));
    // The focus stays in the list, on the song now in its place, rather than falling to the page.
    await alex.waitForFunction(() => document.activeElement?.closest(".inbox.is-to-you .suggestion") != null, null, { timeout: WAIT });
    await sentToAlex("Me 2").getByRole("button", { name: "Deny this song" }).click();
    await gone(sentToAlex("Me 2"));
    await visible(answeredByAlex("Me 2").getByRole("button", { name: "Denied", exact: true }));
    // For one of your words: approve marks it a match and adds it there; deny keeps it out.
    await sentToAlex("Days Like These").getByRole("button", { name: "Approve and add this song to Dreamy" }).click();
    await gone(sentToAlex("Days Like These"));
    await visible(answeredByAlex("Days Like These").getByRole("button", { name: "Added", exact: true }));
    await sentToAlex("In My Dreams").getByRole("button", { name: "Deny this song for Dreamy" }).click();
    await gone(sentToAlex("In My Dreams"));
    await visible(answeredByAlex("In My Dreams").getByRole("button", { name: "Denied", exact: true }));
    await visible(toYou.getByText("All answered."));
    await alex.waitForFunction(() => document.activeElement?.id === "to-you-heading", null, { timeout: WAIT });
    await gone(alex.getByRole("navigation", { name: "Main" }).locator(".badge"));

    // Daniel learns each was reviewed, never how, and none of them is shared yet. They wait on nobody now,
    // so they are in Daniel's archive too.
    await nav(daniel, "Your wall").click();
    await nav(daniel, /Friends/).click();
    await daniel.getByRole("button", { name: /^Archive/ }).click();
    for (const title of ["The Process", "Me 2", "Days Like These", "In My Dreams"]) {
      await visible(answeredForDaniel(title).getByRole("button", { name: "Reviewed", exact: true }));
      expect(await mine(title).count()).toBe(0);
      expect(await answeredForDaniel(title).getByRole("button", { name: /Withdraw/ }).count()).toBe(0);
    }
    const text = await daniel.locator("main").innerText();
    expect(text).not.toContain("Denied");

    // Back where the next steps expect each person: Alex on Dreamy, with both approved songs, and Daniel at its link.
    await nav(alex, "Your wall").click();
    await alex.getByRole("button", { name: /^Dreamy,/ }).click();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
    await visible(example(alex, "The Process").getByText("Only you"));
    await visible(example(alex, "Days Like These").getByText("Only you"));
    await daniel.goto(wordLink);
    await visible(daniel.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }));
  });

  test("making the word public opens it to a signed-out stranger, who sees only the shared song", async () => {
    await alex.getByRole("button", { name: "Share…" }).click();
    await alex.getByLabel(/Anyone with the link/).check();
    await visible(shareDialog(alex).getByRole("button", { name: "What everyone sees" }));

    const stranger = await strangerContext.newPage();
    await stranger.goto(wordLink);
    await visible(stranger.getByRole("heading", { name: `${alexName}’s Dreamy`, level: 1 }));
    await visible(stranger.locator('.focus-disc[data-word-color="#45a68b"] .sleeve-disc'));
    const songs = stranger.locator(".shared-word .example");
    expect(await songs.count()).toBe(1);
    await visible(songs.getByText("Chill Day"));
    const text = await stranger.locator("main").innerText();
    expect(text).not.toContain("Warm Nights");
    expect(text).not.toContain("Soft and far away.");
    const overflow = await stranger.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await snap(stranger, "c3-public-signed-out");
    await stranger.close();
  });

  test("ending the friendship closes friends' words at once; Back closes a word; removing a word is final", async () => {
    await alex.getByLabel(/Your friends/).check();
    await visible(shareDialog(alex).getByRole("button", { name: "What your friends see" }));
    await shareDialog(alex).getByRole("button", { name: "Done" }).click();
    await nav(alex, /Friends/).click();
    const card = alex.locator(".friend-card").filter({ hasText: danielName });
    await card.getByRole("button", { name: `Remove ${danielName} as a friend` }).click();
    await card.getByRole("button", { name: "Remove friend" }).click();
    await gone(alex.locator(".friend-card"));

    await daniel.reload();
    await visible(daniel.getByText(`If ${alexName} shared it with friends, it appears once you are friends.`));
    expect(await daniel.locator("main").innerText()).not.toContain("Like hearing a party");

    await nav(alex, "Your wall").click();
    await alex.getByRole("button", { name: /^Dreamy,/ }).click();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
    await alex.goBack();
    await visible(alex.getByRole("heading", { name: "Your Sound Wall" }));
    await alex.goForward();
    await visible(alex.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));

    await alex.getByRole("button", { name: "Remove word" }).click();
    await visible(alex.getByText("Remove Dreamy, its 5 songs, and the suggestions made for it? This cannot be undone."));
    await alex.locator(".confirm").getByRole("button", { name: "Remove word" }).click();
    await visible(alex.getByRole("heading", { name: "Choose a word" }));
  });
});

describe("Journey D: recovering when things go wrong", () => {
  const samName = `sam-${run}`;
  let sam: Page;
  let warmLink = "";

  test("a track that will not load says so and offers SoundCloud, and can still be added", async () => {
    await visible(alex.getByRole("heading", { name: "Choose a word" }));
    await alex.getByRole("button", { name: "Warm", exact: true }).click();
    await visible(alex.getByRole("heading", { name: "Add a song to Warm" }));

    await alexContext.route("https://w.soundcloud.com/**", route => route.abort());
    const row = song(alex, "Better Days");
    await row.getByRole("button", { name: "Play Better Days by LAKEY INSPIRED" }).click();
    await visible(row.getByText("This track isn’t loading here."));
    expect(await row.locator("iframe").isVisible()).toBe(false);
    expect(await row.getByRole("link", { name: "Open it on SoundCloud" }).getAttribute("href"))
      .toBe("https://soundcloud.com/lakeyinspired/better-days");
    await snap(alex, "d1-playback-unavailable");
    await row.getByRole("button", { name: "Choose Better Days" }).click();
    await row.getByRole("button", { name: "Add to Warm" }).click();
    await visible(example(alex, "Better Days"));
    await alexContext.unroute("https://w.soundcloud.com/**");
  });

  test("a track that loads but never starts playing says so and offers SoundCloud", async () => {
    // Reproduces the stall seen once by the playback check: the player is ready, but no audio arrives.
    // The player loads from w.soundcloud.com and widget.sndcdn.com; only the audio comes from here.
    const media = ["https://playback.media-streaming.soundcloud.cloud/**"];
    for (const pattern of media) await alexContext.route(pattern, route => route.abort());
    const row = song(alex, "Chill Day");
    await row.getByRole("button", { name: "Play Chill Day by LAKEY INSPIRED" }).click();
    await row.locator('.track[data-player="ready"]').waitFor({ timeout: 20_000 });
    await visible(row.getByText("Not playing? Press play in the player, or"));
    expect(await row.getByRole("link", { name: "open it on SoundCloud" }).getAttribute("href"))
      .toBe("https://soundcloud.com/lakeyinspired/chill-day");
    await snap(alex, "d1b-playback-stalled");
    for (const pattern of media) await alexContext.unroute(pattern);
  });

  test("a session that ends mid-task keeps what was entered, and the task finishes after signing in again", async () => {
    const row = song(alex, "Journeyman");
    await row.getByRole("button", { name: "Choose Journeyman" }).click();
    await chip(row, "warm bass").click();
    await listeningNote(row, "Warm").fill("The low end.");
    await alexContext.clearCookies();

    await row.getByRole("button", { name: "Add to Warm" }).click();
    await visible(alex.getByText("Your session has ended. Sign in again to continue. What you entered on this page is still here, and you’ll go back to it."));
    // The sign-in form comes to the person instead of waiting at the top of a long page.
    await alex.waitForFunction(() => document.activeElement?.closest(".session-ended") !== null);
    expect(await chip(row, "warm bass").getAttribute("aria-pressed")).toBe("true");
    expect(await listeningNote(row, "Warm").inputValue()).toBe("The low end.");
    await snap(alex, "d2-session-ended");

    const panel = alex.locator(".session-ended");
    await panel.getByLabel("Username").fill(alexName);
    await panel.getByLabel("Password").fill(password);
    await panel.getByRole("button", { name: "Sign in" }).click();
    await gone(panel);
    // Signing in returns the person to the button they pressed.
    await alex.waitForFunction(() => document.activeElement?.textContent?.trim() === "Add to Warm");
    await row.getByRole("button", { name: "Add to Warm" }).click();
    await visible(example(alex, "Journeyman").getByText("The low end."));
    await alex.getByRole("button", { name: "Done" }).click();
  });

  test("a song someone else already suggested is refused with a way forward, keeping the person's place", async () => {
    await alex.getByRole("button", { name: "Share…" }).click();
    await alex.getByLabel(/Anyone with the link/).check();
    await alex.getByRole("button", { name: "Show all 2 songs too" }).click();
    await visible(alex.getByText("Public · 2 of 2 songs shown"));
    warmLink = await alex.getByLabel("Link to this word").inputValue();
    await shareDialog(alex).getByRole("button", { name: "Done" }).click();

    await daniel.goto(warmLink);
    await daniel.getByRole("button", { name: "Suggest a song" }).click();
    const first = song(daniel, "Flickermood");
    await first.getByRole("button", { name: "Choose Flickermood" }).click();
    await first.getByRole("button", { name: "Send suggestion" }).click();
    await visible(daniel.locator(".word-page .suggestion").filter({ hasText: "Flickermood" }));

    sam = await strangerContext.newPage();
    await sam.goto(warmLink);
    await sam.getByRole("button", { name: "Sign in or create an account" }).click().catch(() => {});
    await sam.getByRole("button", { name: "Suggest a song" }).click();
    await createAccount(sam.locator(".word-page"), samName);
    const row = song(sam, "Flickermood");
    await row.getByRole("button", { name: "Choose Flickermood" }).click();
    await row.getByLabel("Why this song?").fill("Same idea.");
    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(row.getByRole("alert").filter({ hasText: "This song has already been suggested for this word. Pick another?" }));
    expect(await row.getByLabel("Why this song?").inputValue()).toBe("Same idea.");
    await snap(sam, "d3-duplicate-suggestion");
  });

  test("a request the server never answers is reported as a failure that keeps the pick, and sending again works", async () => {
    // The engine answers an unanswered request with 500 INTERNAL_ERROR (design/verification/advisories.md).
    // Nothing was written in that case, so trying again is safe.
    const row = song(sam, "Days Like These");
    await row.getByRole("button", { name: "Choose Days Like These" }).click();
    await row.getByLabel("Why this song?").fill("Worth a retry.");
    await strangerContext.route("**/api/suggestions/send", route =>
      route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "INTERNAL_ERROR" }) }));
    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(row.getByRole("alert").filter({ hasText: "Could not send your suggestion. Your pick is still here. Try again." }));
    expect(await row.getByLabel("Why this song?").inputValue()).toBe("Worth a retry.");

    await strangerContext.unroute("**/api/suggestions/send");
    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(sam.locator(".word-page .suggestion").filter({ hasText: "Days Like These" }));
  });

  test("a word removed while someone is suggesting for it is reported plainly, not as sent", async () => {
    const row = song(sam, "Arcade");
    await row.getByRole("button", { name: "Choose Arcade" }).click();

    await alex.getByRole("button", { name: "Remove word" }).click();
    await alex.locator(".confirm").getByRole("button", { name: "Remove word" }).click();
    await visible(alex.getByRole("heading", { name: "Choose a word" }));

    await row.getByRole("button", { name: "Send suggestion" }).click();
    await visible(row.getByRole("alert").filter({ hasText: "You can no longer open this word." }));
    expect(await sam.locator(".word-page .suggestion").filter({ hasText: "Arcade" }).count()).toBe(0);
    await snap(sam, "d4-word-removed");
  });

  test("the account menu reveals sign out, closes with Escape, and signs out", async () => {
    const account = sam.getByRole("button", { name: samName, exact: true });
    const signOut = sam.getByRole("button", { name: "Sign out", exact: true });
    expect(await signOut.count()).toBe(0);
    await account.click();
    expect(await account.getAttribute("aria-expanded")).toBe("true");
    await visible(signOut);
    await sam.keyboard.press("Escape");
    expect(await account.getAttribute("aria-expanded")).toBe("false");
    await sam.waitForFunction(() => document.activeElement?.getAttribute("aria-expanded") === "false");
    await account.click();
    await signOut.click();
    await gone(sam.getByRole("navigation", { name: "Main" }));
    expect(await account.count()).toBe(0);
  });
});

test.skipIf(!!process.env.BASE_URL)("Commons sign-in handles a username collision and returns to the visited wall", async () => {
  const username = `commons-${run}`;
  const owner = `local-${run}`;
  target.commons!.setIdentity("browser-listener", owner);
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(target.url);
    await createAccount(page, owner);
    await page.getByRole("button", { name: owner, exact: true }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await gone(nav(page, "Your wall"));

    const wall = `${target.url}/?wall=${owner}`;
    await page.goto(wall);
    await page.getByRole("button", { name: "Sign in or create an account" }).click();
    const callback = page.waitForResponse(response => new URL(response.url()).pathname === "/auth/commons/callback");
    await page.getByRole("button", { name: "Continue with Commons" }).click();
    expect((await callback).headers()["referrer-policy"]).toBe("no-referrer");
    await visible(page.getByRole("heading", { name: "Choose a username" }));
    await visible(page.getByText("That username is already taken on Sound It Out. Choose another."));
    expect(new URL(page.url()).search).toBe("");
    await page.getByRole("textbox", { name: "Username", exact: true }).fill(username);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.waitForURL(wall);
    await visible(page.getByRole("button", { name: username, exact: true }));
    await visible(page.getByRole("heading", { name: `${owner}’s Sound Wall` }));
    await page.reload();
    await visible(page.getByRole("button", { name: username, exact: true }));
  } finally {
    await context.close();
  }
});

describe("Journey E: add a song from a SoundCloud link", () => {
  test("pasting a song's link adds it the same way as a library song, and its title follows it to a friend", async () => {
    const pasted = "https://soundcloud.com/some-artist/rain-on-tin";
    // SoundCloud's oEmbed endpoint is answered here, so this does not depend on SoundCloud being reachable.
    const oembed = async (route: import("playwright").Route) => {
      const asked = new URL(route.request().url()).searchParams.get("url") ?? "";
      if (asked.includes("/sets/") || asked.endsWith("/a-playlist")) {
        return route.fulfill({ json: { title: "A playlist", author_name: "Some Artist", html: "<iframe src=\"https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Fplaylists%2F55\"></iframe>" } });
      }
      if (asked !== pasted && asked !== "https://api.soundcloud.com/tracks/987654321") return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        json: {
          title: "Rain on Tin by Some Artist",
          author_name: "Some Artist",
          author_url: "https://soundcloud.com/some-artist",
          html: "<iframe src=\"https://w.soundcloud.com/player/?visual=true&url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F987654321&show_artwork=true\"></iframe>",
        },
      });
    };
    const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    context.setDefaultTimeout(WAIT);
    await context.route("https://soundcloud.com/oembed?**", oembed);
    try {
      const page = await context.newPage();
      const name = `linker-${run}`;
      await page.goto(target.url);
      await createAccount(page, name);
      await page.getByRole("button", { name: "Dreamy", exact: true }).click();
      await visible(page.getByRole("heading", { name: "Dreamy", exact: true, level: 1 }));
      const box = page.getByLabel("Paste a SoundCloud track link");
      const filter = page.getByRole("searchbox", { name: "Filter the song library" });
      await filter.fill("Forss");
      await visible(song(page, "Flickermood"));
      await gone(song(page, "Chill Day"));
      await filter.fill("Rain on Tin");
      await visible(page.getByRole("status").filter({ hasText: "No library tracks match “Rain on Tin”." }));

      // What is not a song on SoundCloud is refused beside the box, and nothing is chosen.
      for (const [text, reason] of [
        ["not a link", "Paste a full link, like https://soundcloud.com/artist/song."],
        ["https://evil.example/some-artist/song", "Paste a link from soundcloud.com."],
        ["https://soundcloud.com/some-artist/sets/a-playlist", "That’s a playlist. Paste a link to one song."],
        ["https://soundcloud.com/some-artist/gone", "SoundCloud doesn’t know that link. Check it and try again."],
      ]) {
        await box.fill(text);
        await page.getByRole("button", { name: "Add link" }).click();
        await visible(page.locator(".paste-link").getByRole("alert").filter({ hasText: reason }));
      }
      expect(await page.locator(".picker .song-form").count()).toBe(0);

      await box.fill(pasted + "?si=abc&utm_source=share");
      await page.getByRole("button", { name: "Add link" }).click();
      const row = song(page, "Rain on Tin");
      await visible(page.locator(".artist-group").filter({ hasText: "From your links" }).getByText("Rain on Tin"));
      await visible(row.getByText("Some Artist"));
      expect(await box.inputValue()).toBe("");
      expect(await filter.inputValue()).toBe("Rain on Tin");
      await gone(song(page, "Chill Day"));
      // It is chosen at once, and continues like any song: nothing is picked for a song the app does not know.
      await visible(row.getByText("0 of 5"));
      expect(await row.getByText("Picked to start, change any").count()).toBe(0);
      await chip(row, "warm bass").click();
      await listeningNote(row, "Dreamy").fill("The patter.");
      await row.getByRole("button", { name: "Add to Dreamy" }).click();
      const added = example(page, "Rain on Tin");
      await visible(added.getByText("Only you"));
      await visible(added.getByText("warm bass"));
      await visible(added.getByText("The patter."));
      await visible(page.getByText("For you, “Dreamy” means warm bass."));
      await snap(page, "e1-song-from-link");
      await filter.clear();
      await visible(song(page, "Chill Day"));

      // Played from its track number only, in SoundCloud's player.
      await added.getByRole("button", { name: "Play Rain on Tin by Some Artist" }).click();
      const source = new URL((await added.locator("iframe").getAttribute("src"))!);
      expect(source.origin).toBe("https://w.soundcloud.com");
      expect(source.searchParams.get("url")).toBe("https://api.soundcloud.com/tracks/987654321");

      // Another browser that never saw the link still names the song, looked up from its number.
      await page.getByRole("button", { name: "Share…" }).click();
      await shareDialog(page).getByRole("checkbox", { name: "Rain on Tin by Some Artist" }).check();
      await shareDialog(page).getByLabel(/Anyone with the link/).check();
      await visible(shareDialog(page).getByRole("button", { name: "What everyone sees" }));
      const link = await shareDialog(page).getByLabel("Link to this word").inputValue();
      const elsewhere = await browser.newContext();
      await elsewhere.route("https://soundcloud.com/oembed?**", oembed);
      try {
        const visitor = await elsewhere.newPage();
        await visitor.goto(link);
        await visible(visitor.getByRole("heading", { name: `${name}’s Dreamy`, level: 1 }));
        const shown = visitor.locator(".shared-word .example");
        await visible(shown.getByText("Rain on Tin"));
        await visible(shown.getByText("Some Artist"));
        expect(await shown.getByRole("link", { name: /SoundCloud/ }).getAttribute("href")).toBe("https://soundcloud.com/some-artist");
      } finally {
        await elsewhere.close();
      }
    } finally {
      await context.close();
    }
  });
});
