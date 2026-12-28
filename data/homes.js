// Property catalog (prices in EUR). Loaded only by the host, together with data/products.js.
//
// HOMES holds the real listings. While it is empty, the game uses HOMES_EX: made-up homes with made-up
// prices, always marked "Exemplu" on screen. As soon as HOMES has one listing, the examples are gone.
//
// Before adding a listing:
//  - storia.ro forbids republishing its listings without written consent (storia.ro/reguli, 5.9 and 5.10).
//  - Photos belong to whoever posted them: use your own, or ones you have permission for.
//  - Write the description in your own words. No price (it spoils the game), no agent name, phone
//    number or exact address.
//
// Fields (only i, n, city, area, p and pics are required; leave out what the listing doesn't say):
//  {
//    i:"cluj-marasti-3cam",            // unique id, players can see it, so no price in it
//    n:"Apartament cu 3 camere",       // title
//    city:"Cluj-Napoca", area:"Mărăști",
//    p:149000,                         // asking price, EUR
//    mp:62, mpc:71, land:300,          // usable, built and land area, m²
//    rooms:3, baths:1,
//    floor:"3 din 8",                  // for an apartment
//    levels:"P+1",                     // for a house
//    year:1985, layout:"decomandat", furn:"mobilat", heat:"centrală proprie",
//    balc:"1 balcon", park:"loc propriu", energy:"B",
//    d:"Descrierea proprietății…",
//    pics:["https://…/1.jpg", "https://…/2.jpg"],   // best photo first, at most 20; or img/homes/<file>.jpg
//    src:"imobiliare.ro, 24 decembrie 2026",        // where the price comes from
//    url:"https://…"                   // the listing; shown only after the price is revealed
//  }
const HOMES = [
];

const EX = (id, n) => Array.from({length:n}, (_, j) => `img/homes/${id}-${j+1}.jpg`);
const HOMES_EX = [
  {i:"ex-ap2", n:"Apartament cu 2 camere", city:"Cluj-Napoca", area:"Mărăști", p:139000,
    mp:54, mpc:62, rooms:2, baths:1, floor:"2 din 4", year:1978, layout:"decomandat", furn:"mobilat și utilat",
    heat:"centrală proprie", balc:"1 balcon", park:"la stradă", energy:"C",
    d:"Apartament luminos, cu parchet din lemn masiv și ferestre mari spre sud. Livingul are loc de birou și de zonă de luat masa, iar bucătăria e deschisă spre el. Dormitorul dă spre curtea interioară, deci e liniște noaptea. Baia are cadă și păstrează faianța originală. Balconul e destul de mare pentru o masă mică și câteva ghivece. Blocul a fost izolat termic, iar până la parc și la stația de autobuz faci cinci minute pe jos.",
    pics:EX("ex-ap2", 5)},
  {i:"ex-ap3", n:"Apartament cu 3 camere, stil loft", city:"București", area:"Tineretului", p:239000,
    mp:88, mpc:104, rooms:3, baths:2, floor:"5 din 9", year:2016, layout:"semidecomandat", furn:"mobilat și utilat",
    heat:"centrala blocului, cu contorizare", balc:"1 terasă", park:"1 loc subteran", energy:"A",
    d:"Apartament într-un bloc nou, amenajat în stil industrial, cu pereți din cărămidă aparentă și pardoseală închisă la culoare. Bucătăria are insulă și electrocasnice incluse. Livingul comunică cu un al doilea spațiu de zi, folosit acum ca bibliotecă. Dormitorul principal are loc pentru birou. Există o baie mare și una de serviciu. Clădirea are lift, interfon video și un loc de parcare subteran inclus.",
    pics:EX("ex-ap3", 6)},
  {i:"ex-casa", n:"Casă individuală cu 4 camere", city:"Sibiu", area:"Șelimbăr", p:265000,
    mp:142, mpc:176, land:480, rooms:4, baths:2, levels:"P+1", year:2012, furn:"parțial mobilată",
    heat:"centrală pe gaz, încălzire în pardoseală", balc:"1 terasă", park:"2 locuri în curte", energy:"A",
    d:"Casă cu grădină, potrivită pentru o familie. La parter sunt bucătăria mare, cu insulă și cămară, și zona de luat masa, cu ferestre până în pardoseală și ieșire pe terasă. La etaj sunt dormitoarele și un birou luminos. Curtea e plantată cu gazon și are un copac matur care ține umbră vara. În curte încap două mașini. Școala și grădinița din cartier sunt la zece minute de mers pe jos.",
    pics:EX("ex-casa", 6)}
];

// the same shape as a product, plus re:1 (real estate) and h (the full listing)
const HOMES_ARE_EX = !HOMES.length;
const HOMES_ON = (HOMES_ARE_EX ? HOMES_EX : HOMES).map(h =>
  ({i:h.i, n:h.n, s:`${h.city}, ${h.area}`, st:h.city, p:h.p, u:h.pics[0], re:1, h}));

// Homes to rent: the same fields and rules as HOMES, but p is the monthly rent in EUR.
// A home is either for sale or to rent, never both. While this is empty, "De închiriat" can't be chosen.
const HOMES_RENT = [
];

// rent:1 = to rent. A listing that is also in HOMES (same id or link) is left out.
const RENT_ON = HOMES_RENT.filter(h => !HOMES_ON.some(b => b.i === h.i || (h.url && b.h.url === h.url))).map(h =>
  ({i:h.i, n:h.n, s:`${h.city}, ${h.area}`, st:h.city, p:h.p, u:h.pics[0], re:1, rent:1, h}));
