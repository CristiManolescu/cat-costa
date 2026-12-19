# Cât costă? 🛒

Joc de petrecere: ghiciți prețurile reale (în lei) ale produselor din Lidl și Kaufland România.

- **Ecranul mare (TV):** deschide site-ul, alege „Ecranul mare (TV)”. Apare un cod de 4 litere.
- **Telefoane:** deschide același site, alege „Sunt jucător”, scrie numele și codul.
- Gazda alege **modul de joc**: *Produs individual* (ghicești prețul unui produs) sau *Coș* (4–5 produse aleatorii, ghicești totalul).
- Fiecare trimite prețul de pe telefon; TV-ul dezvăluie prețul real și dă puncte.

Conexiunea TV ↔ telefoane folosește MQTT prin WebSocket securizat (brokeri publici gratuiți shiftr.io pe portul 443, plus HiveMQ și EMQX ca rezervă; fără conturi), deci merge pe orice rețea, inclusiv date mobile.
Funcționează pe orice hosting static (GitHub Pages, Netlify etc.).

100 de produse cu poză. Prețuri: lidl.ro (20 dec 2026) și catalogul Kaufland Sfântu Gheorghe de pe Wolt (dec 2026).
Pozele produselor sunt de pe site-urile magazinelor, folosite pentru un joc privat.
