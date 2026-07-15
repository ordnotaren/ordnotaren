# Synonymträning — webbversion

En Next.js-version av HP-appen: ORD-delens format (fem svarsalternativ),
provläge med tidspress, dagens utmaning med streak, flashkort, repetition
av svåra ord och en sökbar ordlista med 1 130+ klassiska HP-ord.

Skillnaden mot Claude-artefakten: åtkomstkoden kollas **på servern**
(`/api/verify-code`), aldrig i klientkoden. Ingen kan öppna webbläsarens
utvecklarverktyg och läsa ut koderna, till skillnad från artefakt-versionen.

---

## 1. Varför Netlify och inte Vercel

Du bad specifikt om en plattform utan regler mot att sälja/tjäna pengar.
Det styr valet:

| Plattform | Gratisnivå tillåter kommersiellt bruk? |
|---|---|
| **Vercel (Hobby)** | ❌ Nej — användarvillkoren förbjuder uttryckligen betalningar, prenumerationer och annonser (t.ex. Google AdSense) på Hobby-planen. Överträdelse kan leda till att sajten stängs av. Kommersiellt bruk kräver Pro (~$20/mån). |
| **Netlify (Free)** | ✅ Ja — Netlifys gratisplan tillåter uttryckligen kommersiella projekt, annonser och betalningar. |
| **Cloudflare Pages (Free)** | ✅ Ja — samma sak, kommersiellt bruk uttryckligen tillåtet, och obegränsad bandbredd. |

**Rekommendation: Netlify.** Den har officiellt förstahandsstöd för Next.js
(App Router, middleware och API-routes fungerar rakt av, ungefär som på
Vercel), vilket gör det här projektet driftsätt-klart utan ändringar.

Cloudflare Pages är ett bra alternativ om du växer och vill ha ännu högre
gratisgränser, men kräver en extra adapter (`@cloudflare/next-on-pages`)
och stödjer inte alla Next.js-funktioner (bl.a. viss middleware) lika
sömlöst. Bra att känna till för framtiden, men börja på Netlify.

*(Villkor för gratisnivåer ändras ibland — kolla alltid leverantörens
aktuella prissida/villkor innan lansering, särskilt om du börjar ta betalt
eller visa annonser i stor skala.)*

---

## 2. Kom igång lokalt

```bash
npm install
cp .env.example .env.local
```

Öppna `.env.local` och sätt:

- `ACCESS_CODES` — kommaseparerad lista med giltiga koder, t.ex. `HOGSKOLA24,SYNONYM100`
- `SESSION_SECRET` — en lång slumpad sträng (kör `openssl rand -hex 32` i terminalen)

```bash
npm run dev
```

Öppna `http://localhost:3000` — du slussas till kod-sidan (`/unlock`).
Ange en av dina koder från `.env.local` för att komma in.

---

## 3. Driftsätta på Netlify

1. Skapa ett GitHub-repo och pusha upp mappen.
2. Gå till [app.netlify.com](https://app.netlify.com) → **Add new site → Import an existing project**.
3. Koppla ditt GitHub-repo. Netlify känner automatiskt igen Next.js —
   inga byggkommandon behöver ändras.
4. Under **Site settings → Environment variables**, lägg till samma
   variabler som i `.env.local`:
   - `ACCESS_CODES`
   - `SESSION_SECRET`
5. Deploy. Klart — din sajt har en riktig, server-validerad kodspärr.

---

## 4. Hur koderna funkar (och begränsningen värt att känna till)

- Koden skickas till `/api/verify-code`, jämförs mot `ACCESS_CODES` på
  servern, och vid rätt kod sätts en signerad, `httpOnly`-kaka.
  `middleware.ts` kollar den kakan på alla sidor utom `/unlock`.
  Koderna finns aldrig i JavaScript som skickas till webbläsaren.
- **Begränsning:** alla som har koden delar samma "kontotyp" — det finns
  inget sätt idag att se *vem* som använde en kod, stänga av en enskild
  kund, eller sälja tidsbegränsad åtkomst per person. Det duger fint för
  att komma igång och sälja en engångskod, men för riktig kundhantering
  (se nedan) behöver du en databas.
- Statistik (poäng, streak, missade ord) sparas i webbläsarens
  `localStorage` — per enhet, inte per person. Om samma person loggar in
  på mobilen och datorn ser de olika statistik.

---

## 5. Nästa steg: riktiga konton, betalning och statistik som synkas

När du vill sälja på riktigt (egna inloggningar, se vilka kunder som
betalat, statistik som följer kontot mellan enheter) är nästa steg:

1. **Supabase** (gratis nivå, ingen begränsning mot kommersiellt bruk) —
   ger dig databas + inloggning (e-post/lösenord eller magic link) med
   några rader kod. Byt ut `lib/storage.ts` mot anrop till Supabase
   istället för `localStorage`, och `verify-code`-routen mot en riktig
   kontotabell med t.ex. "aktiv till"-datum per köp.
2. **Betalningar:** Stripe Checkout (eller Lemon Squeezy/Paddle, som
   sköter moms åt dig automatiskt vid internationell försäljning) —
   en webhook som skapar/förlänger kontot i Supabase när betalningen
   går igenom.
3. **Annonser:** fullt tillåtet på Netlifys gratisnivå. Google AdSense
   går att lägga till direkt i `layout.tsx`.

Säg till om du vill att jag bygger vidare med Supabase + Stripe härnäst —
det är ett naturligt nästa steg från det du har nu.

---

## Projektstruktur

```
src/
  app/
    page.tsx              → skickar vidare till /game
    unlock/page.tsx        → kodinmatning
    game/page.tsx           → själva appen (skyddad av middleware)
    api/verify-code/route.ts → validerar koden server-side
    api/logout/route.ts      → rensar sessionskakan
    layout.tsx, globals.css  → typsnitt (Caveat + JetBrains Mono) och delade stilar
  components/
    Game.jsx               → hela spelet (portat från Claude-artefakten)
    UnlockForm.tsx          → formuläret på /unlock
    LogoutLink.tsx
  lib/
    words.ts                → ordbanken, 1 130+ ord
    storage.ts               → statistik i localStorage (byt ut mot databas senare)
    session.ts                → kakosignering för åtkomstspärren
  middleware.ts              → skyddar alla sidor utom /unlock
```
