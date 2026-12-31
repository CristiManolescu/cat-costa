// What the tests share: opening screens, and a check on everything the server sends them.
import { type Browser, expect, type Page } from "@playwright/test";

const PHONE = { width: 412, height: 860 }, TV = { width: 1440, height: 810 };

/** Opens a screen as if on its own device. Fails the test on script errors and on prices sent too early. */
export async function device(browser: Browser, hash: string, kind: "tv" | "phone" = "phone"): Promise<Page> {
  const context = await browser.newContext({ viewport: kind === "tv" ? TV : PHONE });
  // no other site is asked for anything; a photo from there becomes a grey picture
  await context.route((url) => url.protocol === "https:" && url.origin !== process.env.BASE_URL, (route) =>
    route.request().resourceType() === "image"
      ? route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"><path fill="#999" d="M0 0h4v3H0z"/></svg>' })
      : route.abort());
  // lets a test cut the connection
  await context.addInitScript(() => {
    const Real = window.WebSocket, open: WebSocket[] = [];
    window.WebSocket = class extends Real {
      constructor(url: string | URL, protocols?: string | string[]) { super(url, protocols); open.push(this); }
    };
    Object.assign(window, { cutConnections: () => open.forEach((ws) => ws.close()) });
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => { throw e; });
  page.on("websocket", (ws) => ws.on("framereceived", ({ payload }) => {
    const text = String(payload);
    if (text.includes('"phase":"guess"') && /"(price|prices|source)":/.test(text)) throw new Error(`price sent too early: ${text}`);
  }));
  await page.goto("/" + hash);
  return page;
}
export const cutConnection = (page: Page): Promise<void> =>
  page.evaluate(() => (window as unknown as { cutConnections(): void }).cutConnections());

export async function openTv(browser: Browser): Promise<{ tv: Page; code: string }> {
  const tv = await device(browser, "#tv", "tv");
  await expect(tv.locator("#hCode")).toHaveText(/^[A-Z]{4}$/, { timeout: 25_000 });
  return { tv, code: await tv.locator("#hCode").innerText() };
}
/** Joins by invite link, so only the name is typed. */
export async function join(browser: Browser, code: string, name: string): Promise<Page> {
  const phone = await device(browser, `#joc=${code}`);
  await phone.getByLabel("Numele tău").fill(name);
  await phone.getByRole("button", { name: "Intră" }).click();
  await expect(phone.getByText(`Ești în joc, ${name}!`)).toBeVisible();
  return phone;
}
export async function guess(phone: Page, price: string): Promise<void> {
  await phone.locator("#pG").fill(price);
  await phone.locator("#pGF button").click();
}
