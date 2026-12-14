// Kiemo studijos nustatymai. Šį failą galima keisti neliečiant programos kodo.
// Jei studija įdėta į svetainę per embed.js, svetainė kai kuriuos nustatymus
// perduoda pati (žr. INTEGRACIJA.md).
window.BRIKERS_STUDIO_CONFIG = Object.assign({
  // Google Analytics 4 matavimo ID, pvz. 'G-ABC123XYZ9'. Tuščias = į GA niekas nesiunčiama.
  ga4MeasurementId: 'G-ZDGR13VJSD',
  // Prieš siunčiant duomenis į GA, lankytojo paklausiama sutikimo (ES slapukų taisyklės).
  // Įdėtoje studijoje sutikimą valdo svetainė, todėl ši juosta ten nerodoma.
  requireConsent: true,
  // Svetainių adresai, kurios gali įdėti studiją ir gauti jos įvykius, pvz. ['https://www.brikers.lt'].
  // Tuščias sąrašas = bet kuri svetainė (tinka bandymams).
  hostOrigins: [],
  // Numatyti kiekiai, kai pasirinkimas dedamas į krepšelį.
  cartDefaults: { pavingM2: 10, kerbM: 10 },
  // Užklausa iš krepšelio. quoteEndpoint: adresas, kuriuo forma išsiunčiama (WordPress įskiepis
  // „Brikers kiemo studijos užklausos“, žr. INTEGRACIJA.md).
  // Jei jo nėra, bet nurodytas quoteEmail, mygtukas atidaro lankytojo pašto programą. Abu tušti = mygtuko nėra.
  quoteEndpoint: 'https://brikers.lt/wp-json/brikers/v1/kiemo-uzklausa',
  quoteEmail: 'infolt@brikers.lt',
  // Privatumo politikos nuoroda prie sutikimo užklausos formoje (neprivaloma).
  privacyUrl: 'https://brikers.lt/privatumo-politika/'
}, window.BRIKERS_STUDIO_CONFIG || {});
