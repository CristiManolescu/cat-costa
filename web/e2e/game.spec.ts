import { expect, test } from "@playwright/test";
import { cutConnection, device, guess, join, openTv } from "./table";

test("a game on the TV, from the lobby to the standings", async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const ana = await join(browser, code, "Ana");
  // Dan types the code instead of using the link
  const dan = await device(browser, "");
  await dan.getByRole("button", { name: "Am un cod de joc" }).click();
  await dan.getByLabel("Numele tău").fill("Dan");
  await dan.getByLabel("Codul jocului").fill(code.toLowerCase());
  await dan.getByRole("button", { name: "Intră" }).click();
  await expect(tv.locator("#hSideTitle")).toHaveText("Jucători (2)");

  await tv.getByLabel("Runde").selectOption("5");
  await tv.getByRole("button", { name: "Începe jocul" }).click();
  for (let round = 1; round <= 5; round++) {
    await expect(tv.locator(".rnd")).toContainText(`Produsul ${round} din 5`);
    await expect(tv.locator("#hTimer")).toHaveText(/^\d+$/);
    await guess(ana, "10");
    await expect(ana.getByText("Ai trimis 10,00 lei")).toBeVisible();
    await expect(tv.locator("#hPlayers")).toContainText("a introdus răspunsul");
    await guess(dan, "5000");
    // everyone answered: the price shows by itself
    await expect(tv.locator(".pricetag")).toBeVisible();
    await expect(tv.locator(".src")).toContainText("Sursa prețului: ");
    await expect(tv.locator(".res .row")).toHaveCount(2);
    await expect(ana.locator(".bigpts")).toHaveText(/^\+\d+$/);
    await expect(ana.locator("#pNx")).toContainText(/ în \d+ s/);
    await tv.locator("#hNext").click();
  }
  await expect(tv.getByRole("heading", { name: "Ana a câștigat!" })).toBeVisible();
  await expect(ana.getByRole("heading", { name: "Ai câștigat!" })).toBeVisible();
  await expect(dan.getByText("Locul 2")).toBeVisible();

  await tv.getByRole("button", { name: "Joc nou, aceiași jucători" }).click();
  await expect(ana.locator("#pG")).toBeVisible();
  await expect(tv.locator("#hScore")).toContainText("0 p");
});

test("reloads and lost connections don't lose anything", async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const ana = await join(browser, code, "Ana");
  await join(browser, code, "Dan");
  await tv.getByLabel("Adaugă jucător fără telefon").fill("Bunica");
  await tv.locator("#hManAdd").click();
  await tv.getByRole("button", { name: "Începe jocul" }).click();
  await guess(ana, "12,50");
  await tv.getByLabel("Ghicitul lui Bunica").fill("7,25");
  await expect(tv.locator("#hPlayers")).toContainText("a introdus răspunsul");

  await ana.reload();
  await expect(ana.locator("#pG")).toHaveValue("12,5");
  await expect(ana.getByText("Ai trimis 12,50 lei")).toBeVisible();
  await tv.reload();
  await expect(tv.locator("#hCode")).toHaveText(code);
  await expect(tv.getByLabel("Ghicitul lui Bunica")).toHaveValue("7,25");

  await cutConnection(ana);
  await guess(ana, "20");
  await cutConnection(tv);
  await expect(tv.locator(".netInfo").first()).toHaveText("Conectat la joc.");
  await expect(ana.locator(".netInfo").last()).toHaveText("Conectat la joc.");
  await expect(tv.locator("#hSideTitle")).toHaveText("Jucători (3)");
  await tv.getByRole("button", { name: "Dezvăluie prețul" }).click();
  await expect(tv.locator(".res .row", { hasText: "Ana" })).toContainText("20,00 lei");
  await expect(tv.locator(".res .row", { hasText: "Bunica" })).toContainText("7,25 lei");
});

test("a game only on phones, with baskets", async ({ browser }) => {
  const host = await device(browser, "");
  await host.getByRole("button", { name: "Joc doar pe telefoane" }).click();
  await host.getByLabel("Numele tău").fill("Gazda");
  await host.getByRole("button", { name: "Creează jocul" }).click();
  const code = await host.locator(".pcode").innerText({ timeout: 25_000 });
  const ana = await join(browser, code, "Ana");
  await host.getByLabel("Mod de joc").selectOption("basket");
  await expect(host.getByLabel("Timp pe produs")).toHaveValue("45");
  await host.getByRole("button", { name: "Începe jocul" }).click();
  await expect(ana.getByText("Coșul 1 din 10. Scrie totalul.")).toBeVisible();
  await guess(ana, "50");
  await expect(host.getByText("Au trimis 1 din 2")).toBeVisible();
  await host.reload();
  await guess(host, "60");
  for (const phone of [host, ana]) {
    await expect(phone.getByText("Totalul real")).toBeVisible();
    await expect(phone.getByRole("heading", { name: "Clasament" })).toBeVisible();
    await expect(phone.locator(".ptab").first().locator("li")).toHaveCount(2);
  }
  await host.getByRole("button", { name: "Următorul coș" }).click();
  await expect(ana.getByText("Coșul 2 din 10")).toBeVisible();
});

test("a solo game, with a reload in the middle", async ({ browser }) => {
  const me = await device(browser, "");
  await me.getByRole("button", { name: "Joc de unul singur" }).click();
  await me.getByLabel("Categorie").selectOption("fast", { timeout: 25_000 });
  await me.locator("#dd summary").click();
  await me.getByLabel("KFC").check();
  await expect(me.locator("#dd summary")).toHaveText("KFC");
  await expect(me.locator("#dd")).toHaveAttribute("open");
  await me.getByRole("heading", { name: "Joc de unul singur" }).click();
  await expect(me.locator("#dd")).not.toHaveAttribute("open");
  await me.getByRole("button", { name: "Începe jocul" }).click();
  for (let round = 1; round <= 5; round++) {
    await expect(me.getByText(`Produsul ${round} din 5`)).toBeVisible();
    await expect(me.locator(".store")).toHaveText("KFC");
    if (round === 2) await me.reload();
    if (round === 3) await me.getByRole("button", { name: "Nu știu, arată prețul" }).click();
    else await guess(me, "20");
    await expect(me.locator(".preal")).toBeVisible();
    await me.locator("#cNext").click();
  }
  await expect(me.getByText("Ăsta e primul tău record")).toBeVisible();
  await expect(me.locator(".recap > div")).toHaveCount(5);
  await expect(me.getByText("Fără răspuns, costă")).toHaveCount(1);
  // the choices are kept for the next game
  await me.getByRole("button", { name: "Schimbă setările" }).click();
  await expect(me.locator("#dd summary")).toHaveText("KFC");
});

test("properties: photos, details, prices in euros", async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const ana = await join(browser, code, "Ana");
  await tv.getByLabel("Categorie").selectOption("home");
  await expect(tv.locator(".badge.wip")).toHaveText("În lucru");
  await expect(tv.getByLabel("Timp pe proprietate")).toHaveValue("90");
  await expect(tv.getByLabel("Tip")).toHaveValue("buy");
  // made-up homes, until api/data/homes.json has real listings
  const examples = await tv.getByText("proprietăți de exemplu").isVisible();
  await tv.getByRole("button", { name: "Începe jocul" }).click();
  await expect(tv.locator(".rnd")).toContainText(/Proprietatea 1 din \d+/);
  for (const screen of [tv, ana]) {
    await expect(screen.getByText("Exemplu, nu e un anunț real")).toBeVisible({ visible: examples });
    await expect(screen.getByText("Suprafață utilă", { exact: true })).toBeVisible();
  }
  await ana.locator(".gnext").click();
  await expect(ana.locator(".gcount")).toHaveText(/^2 \/ \d+$/);
  await ana.locator(".gslide").nth(1).click();
  await expect(ana.locator("#viewer")).toBeVisible();
  await ana.getByRole("button", { name: "Închide" }).click();
  await ana.locator("#pG").fill("150k");
  await expect(ana.getByText("Adică 150.000 €")).toBeVisible();
  await guess(ana, "150k");
  await expect(ana.getByText("Tu ai zis 150.000 €")).toBeVisible();
  await expect(tv.locator(".ppm")).toBeVisible();
  await expect(tv.locator(".src")).toContainText(examples ? "exemplu, preț inventat" : "Vezi anunțul");
});

test("homes to rent can be chosen only when there are listings", async ({ browser }) => {
  const { tv } = await openTv(browser);
  await tv.getByLabel("Categorie").selectOption("home");
  const rent = tv.getByRole("option", { name: "De închiriat" });
  if ((await rent.textContent())?.includes("în curând")) {
    await expect(rent).toBeDisabled();
    return;
  }
  await tv.getByLabel("Tip").selectOption("rent");
  await expect(tv.locator(".hnote")).toContainText("euro pe lună");
});

test("the host removes a player and locks the game", async ({ browser }) => {
  const { tv, code } = await openTv(browser);
  const ana = await join(browser, code, "Ana");
  const kick = tv.getByRole("button", { name: "Scoate pe Ana din joc" });
  await kick.click();
  await expect(kick).toHaveText("Sigur?");
  await kick.click();
  await expect(ana.getByText("Gazda te-a scos din joc.")).toBeVisible();
  await expect(tv.locator("#hSideTitle")).toHaveText("Jucători (0)");
  await tv.getByRole("button", { name: "Nu mai primi jucători" }).click();
  await expect(tv.locator("#hLock")).toHaveText("Primește din nou jucători");
  const eva = await device(browser, `#joc=${code}`);
  await eva.getByLabel("Numele tău").fill("Eva");
  await eva.getByRole("button", { name: "Intră" }).click();
  await expect(eva.getByText("Gazda nu mai primește jucători noi.")).toBeVisible();
});

test("a wrong code, and a page from another site", async ({ browser, request }) => {
  const phone = await device(browser, "#joc=ZZZZ");
  await phone.getByLabel("Numele tău").fill("Ana");
  await phone.getByRole("button", { name: "Intră" }).click();
  await expect(phone.getByText("Nu găsim niciun joc cu codul ăsta.")).toBeVisible();
  const create = { screen: "solo", name: null, settings: null };
  expect((await request.post("/api/games", { data: create, headers: { origin: "https://example.com" } })).status()).toBe(403);
  // the prices are nowhere on the site
  expect(await (await request.get("/api/photos")).text()).not.toContain("price");
});
