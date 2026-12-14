# Analitika, krepšelis ir įdėjimas į svetainę

Šis aprašas skirtas tam, kas jungs kiemo studiją prie Google Analytics ir prie Brikers svetainės.
Studijos 3D kodas šioms funkcijoms nekeičiamas: `realistic-app.js` tik perduoda dabartinį pasirinkimą
(`selectionSnapshot()`), o visa kita yra atskiruose failuose.

| Failas | Paskirtis |
| --- | --- |
| `studio-config.js` | Nustatymai: GA4 ID, sutikimas, leidžiamos svetainės, numatyti kiekiai, užklausos el. paštas |
| `analytics.js` | Įvykiai ir laikas, praleistas prie kiekvieno pasirinkimo |
| `cart.js`, `cart.css` | Krepšelis, sutikimo juosta |
| `embed-bridge.js` | Ryšys su svetaine, kai studija įdėta (`postMessage`) |
| `studio-services.js` | Sujungia viską su studija, `window.BrikersStudio` |
| `embed.js` | Įkeliamas **svetainėje**: įdeda studiją ir perduoda jos įvykius |
| `embed-demo.html` | Bandomasis puslapis: studija su svetainės krepšeliu ir įvykių žurnalu |

## 1. Kas matuojama

Kiekvienas įvykis turi bendrus parametrus: `product_id`, `product_name`, `product_category`, `colour_id`,
`colour_name`, `colour_surface` (Colour, Abrasive, Signature, Colourmix…), `colour_layout`, `pattern_name`,
`kerb_name`, `kerb_colour_name`. Kai pasirinktos kelios spalvos, jos sujungiamos „ + “.

| Įvykis | Kada | Papildomi parametrai |
| --- | --- | --- |
| `configurator_ready` | Studija parodė kiemą | `load_seconds`, `embedded` |
| `configurator_select` | Lankytojas pakeitė gaminį, spalvą, raštą, spalvų išdėstymą, bortą ar borto spalvą | `option_type` (`product`, `colour`, `pattern`, `colour_layout`, `kerb`, `kerb_colour`), `option_name` |
| `configurator_time` | Pasirinkimas pasikeitė arba lankytojas išėjo / perjungė kortelę | `dwell_seconds` – kiek sekundžių žiūrėta į šį pasirinkimą |
| `view_item` | Pasikeitė rodoma trinkelė ar bortas | `items` (GA4 prekė) |
| `add_to_cart`, `remove_from_cart`, `view_cart` | Krepšelio veiksmai | `items` su `quantity` (m² arba m) |
| `configurator_cart_export` | Krepšelis atsisiųstas, nukopijuotas arba išsiųstas el. paštu | `method`, `item_count` |
| `configurator_save`, `configurator_image`, `configurator_camera` | Išsaugotas pasirinkimas, atsisiųstas vaizdas, pakeistas rakursas | `camera` |

Laikas skaičiuojamas tik tada, kai studijos langas matomas ir lankytojas aktyvus: po minutės be pelės,
klaviatūros ar lietimo skaičiavimas sustoja, kol žmogus vėl ką nors padaro. Vienas matavimas ne ilgesnis
nei 30 min., trumpesni nei 1 s nesiunčiami.

GA4 prekės (`items`): `item_id` = gaminio ID, `item_name` = gaminys, `item_variant` = spalva,
`item_category` = „Trinkelės“ arba „Bortai“, `item_category2` = gaminio grupė, `item_category3` = klojimo raštas,
`item_category4` = paviršius, `item_category5` = spalvų išdėstymas, `item_brand` = „Brikers“,
`item_list_name` = „Kiemo studija“ (pagal jį studijos prekes galima atskirti nuo parduotuvės).

Patikrinti be GA: atidarykite studiją su `?analytics=debug` ir žiūrėkite naršyklės konsolę, arba naršyklės
konsolėje įveskite `BrikersStudio.analytics.log`.

## 2. Google Analytics 4 įjungimas

1. GA4 nuosavybėje: *Administravimas → Duomenų srautai → Žiniatinklis*, nukopijuokite matavimo ID (`G-…`).
2. Įrašykite jį į `studio-config.js`: `ga4MeasurementId: 'G-…'`.
3. Kol lankytojas nepaspaudė „Leisti“, į Google niekas nesiunčiama (įvykiai laukia atmintyje ir išsiunčiami
   po sutikimo). Reklamos slapukai visada išjungti. Jei svetainė jau turi savo sutikimo sprendimą,
   naudokite įdėjimą per `embed.js` (žr. 4 dalį) – tada sutikimą valdo svetainė.
4. GA4 *Administravimas → Pasirinktiniai apibrėžimai* užregistruokite įvykio apimties dimensijas:
   `product_name`, `product_category`, `colour_name`, `colour_surface`, `colour_layout`, `pattern_name`,
   `kerb_name`, `kerb_colour_name`, `option_type`, `option_name`, `camera`;
   ir pasirinktinę metriką `dwell_seconds` (matavimo vienetas – sekundės).
   Duomenys ataskaitose atsiranda per 24–48 val. nuo registracijos.

Kur žiūrėti:

* **Populiariausi gaminiai ir spalvos:** *Ataskaitos → Pajamų gavimas → El. prekybos pirkimai*.
  Dimensija „Prekės pavadinimas“ arba „Prekės variantas“ (spalva), metrikos „Peržiūrėtos prekės“ ir
  „Į krepšelį įdėtos prekės“. Raštas – „Prekės kategorija 3“.
* **Kiek laiko žiūrima:** *Tyrinėti → Laisva forma*. Eilutės: `colour_name` (arba `product_name`,
  `pattern_name`), reikšmės: `dwell_seconds` (suma) ir „Įvykių skaičius“, filtras: įvykio pavadinimas =
  `configurator_time`. Vidutinis laikas = suma / įvykių skaičius.
* **Kas keičiama dažniausiai:** tas pats, įvykis `configurator_select`, eilutės `option_type` ir `option_name`.

## 3. Krepšelis

„Į krepšelį“ prideda dvi eilutes: trinkelę (gaminys, spalvos, raštas, išdėstymas; kiekis m²) ir bortą
(modelis, spalva; kiekis m, 1 vnt. = 1 m). Numatyti kiekiai – `cartDefaults` faile `studio-config.js`.
Tas pats pasirinkimas antrą kartą nepridedamas, atidaromas krepšelis.

Kol svetainės krepšelio nėra, krepšelis saugomas naršyklėje (`localStorage`, raktas `brikers-cart-v1`),
jį galima atsisiųsti tekstu, nukopijuoti arba (jei nurodytas `quoteEmail`) išsiųsti el. laišku.

Duomenų formatas (`BrikersStudio.cart.payload()`, taip pat `cart:add` ir `cart:change` pranešimuose):

```json
{
  "source": "brikers-kiemo-studija", "version": 1, "createdAt": "2026-12-14T13:00:00.000Z",
  "items": [
    { "key": "paving|victorian|grey|single|hexagons", "type": "paving", "unit": "m2", "quantity": 10,
      "product": { "id": "victorian", "name": "Victorian 6 Modern", "category": "Nestandartinės formos", "dimensions": "230 × 200 × 60 mm" },
      "colours": [ { "id": "grey", "name": "Pilka", "surface": "Colour", "swatch": "https://…/plain-photo-grey-swatch.webp" } ],
      "colourLayout": { "id": "single", "name": "Viena spalva" },
      "pattern": { "id": "hexagons", "name": "Šešiakampių elementų tinklas" },
      "link": "https://…/?product=victorian&main=grey&border=quadro-grey&kerb=quadroLow&pattern=hexagons" },
    { "key": "kerb|quadroLow|quadro-grey", "type": "kerb", "unit": "m", "quantity": 10,
      "kerb": { "id": "quadroLow", "name": "QUADRO žemas", "dimensions": "1000 × 149 × 220 mm" },
      "colour": { "id": "quadro-grey", "name": "Pilka", "surface": "QUADRO", "swatch": "https://…" } }
  ]
}
```

Parduotuvė prekę ras pagal `product.id` + `colours[].id` (trinkelės) ir `kerb.id` + `colour.id` (bortai).
Šiuos ID studija laiko pastovius, todėl juos galima susieti su parduotuvės SKU viena lentele.

## 4. Įdėjimas į svetainę

Paprasčiausia – du elementai svetainės puslapyje:

```html
<div data-brikers-studio data-cart="host" style="height:85vh"></div>
<script src="https://STUDIJOS-ADRESAS/embed.js" async></script>
```

`embed.js` sukuria `iframe`, nustato ryšį ir:

* studijos įvykius siunčia į svetainės `gtag('event', …)`, o jei jo nėra – į `window.dataLayer`
  (Google Tag Manager; el. prekybos įvykiai – su `ecommerce.items`). Taip įvykiai patenka į svetainės GA
  ir paklūsta svetainės slapukų sutikimui. Išjungti: `data-analytics="off"`.
* su `data-cart="host"` mygtukas „Į krepšelį“ studijoje nebeturi savo krepšelio, o svetainei siunčia
  įvykį `brikers:add-to-cart`. Be šio nustatymo veikia studijos krepšelis.

```js
document.querySelector('[data-brikers-studio]').addEventListener('brikers:add-to-cart', event => {
  for (const item of event.detail.items) {
    // Čia svetainė įdeda prekę į savo krepšelį, pvz. pagal SKU lentelę:
    // item.type === 'paving' ? sku(item.product.id, item.colours[0].id) : sku(item.kerb.id, item.colour.id)
    // kiekis: item.quantity (m² arba m)
  }
});
```

Kiti konteinerio įvykiai: `brikers:ready`, `brikers:selection` (kiekvienas pasirinkimo pakeitimas),
`brikers:analytics`, `brikers:cart-change`. Tą patį galima padaryti ir programiškai:
`BrikersStudioEmbed.mount(element, { cart: 'host', onAddToCart(payload) {…}, onSelection(payload) {…} })`.

Pradinį pasirinkimą (pvz. gaminio puslapyje) galima nurodyti: `data-product="komo8Modern"`,
`data-main="komo-grey"`, `data-kerb="quadro8"`, `data-pattern="…"`.

Saugumas: `studio-config.js` → `hostOrigins: ['https://www.brikers.lt']` leidžia studijai bendrauti tik su
nurodyta svetaine. Kol sąrašas tuščias, studija atsako bet kuriam puslapiui (bandymams). Studija pati
neskaito jokių svetainės duomenų, o siunčia tik pasirinkimą ir krepšelį.

Jei svetainė ir studija bus tame pačiame domene (pvz. `brikers.lt/kiemo-studija/`), studiją galima atidaryti
ir atskiru puslapiu – tada GA įjungiamas per `studio-config.js`.

Bandymas: `embed-demo.html` (studija tame pačiame aplanke) rodo svetainės krepšelį ir `dataLayer` įvykius.
