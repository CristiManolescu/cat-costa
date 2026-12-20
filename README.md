# Cât costă? 🛒

Joc de petrecere: ghiciți prețurile reale (în lei) ale produselor din supermarketurile românești și de la fast-food-uri.

- **Gazda (TV):** deschide site-ul, alege „Gazdă (TV)”. Apare un cod de 4 litere.
- **Joc doar pe telefoane (fără TV):** cineva alege „Joc doar pe telefoane”, își scrie numele și primește un cod. Ceilalți intră cu „Sunt jucător” și codul. Toată lumea vede produsele, prețul real, punctele, runda și clasamentul pe telefon; cel care a creat jocul joacă și el și trece la produsul următor.
- **Telefoane:** deschide același site, alege „Sunt jucător”, scrie numele și codul.
- Gazda alege **categoria**: *Supermarket* (Lidl, Kaufland, Carrefour, Auchan, fără etichete de magazin) sau *Fast-food* (KFC, Taco Bell, Mesopotamia, Noodle Pack, cu numele restaurantului afișat; se poate alege un singur lanț).
- La *Supermarket*, gazda alege **modul de joc** (la *Fast-food* se joacă doar pe produse individuale): *Produs individual* (ghicești prețul unui produs) sau *Coș* (4–5 produse aleatorii, ghicești totalul).
- Fiecare trimite prețul de pe telefon; TV-ul dezvăluie prețul real și dă puncte.

Conexiunea TV ↔ telefoane folosește MQTT prin WebSocket securizat (brokeri publici gratuiți shiftr.io pe portul 443, plus HiveMQ și EMQX ca rezervă; fără conturi), deci merge pe orice rețea, inclusiv date mobile.
Funcționează pe orice hosting static (GitHub Pages, Netlify etc.).

160 de produse de supermarket și 161 de produse fast-food, toate cu poză.

Prețuri supermarket: lidl.ro (20 dec 2026), carrefour.ro (dec 2026), catalogul Kaufland Sfântu Gheorghe și Auchan Brașov Coresi de pe Wolt (dec 2026).
Prețuri fast-food: numai de pe site-urile oficiale: kfc.ro, taco-bell.ro, mesopotamia.ro, noodlepack.ro (dec 2026).

Verificarea pozelor: deschide `index.html#verifica`.
Pozele produselor sunt de pe site-urile magazinelor, folosite pentru un joc privat.
