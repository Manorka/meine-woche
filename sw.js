// Hält die App-Dateien auf dem Gerät, damit die App auch ohne Verbindung startet.
// Wochenwerte und Tagebuch laufen nicht durch diesen Speicher. Um die kümmert sich index.html.
const APP = "app", MESSWERTE = "messwerte";
const DATEIEN = ["./", "migraene.html", "tag.html", "manifest.json", "symbol-180.png", "symbol-512.png"];

self.addEventListener("install", ereignis => {
  self.skipWaiting();
  // Am Zwischenspeicher des Browsers vorbei. Der gibt Dateien von GitHub zehn Minuten lang alt heraus.
  const frisch = DATEIEN.map(datei => new Request(datei, { cache: "reload" }));
  ereignis.waitUntil(caches.open(APP).then(speicher => speicher.addAll(frisch)));
});

self.addEventListener("activate", ereignis => ereignis.waitUntil(self.clients.claim()));

self.addEventListener("fetch", ereignis => {
  const { method, url } = ereignis.request, { origin, pathname: pfad } = new URL(url);
  if (method !== "GET" || /\/(woche|tagebuch)\.json$|\.csv$/.test(pfad)) return;
  if (/\/(verlauf|tage\/[\d-]+)\.json$/.test(pfad)) ereignis.respondWith(messwerte(ereignis.request));
  else if (origin === location.origin) ereignis.respondWith(app(ereignis));  // der Wetterdienst nicht
});

// Seiten kommen frisch aus dem Netz, damit eine neue Fassung sofort da ist. Antwortet es nicht innerhalb von anderthalb
// Sekunden oder gar nicht, öffnet sich die gespeicherte Fassung. Alles andere kommt gleich aus dem Speicher.
async function app(ereignis) {
  const speicher = await caches.open(APP);
  const bekannt = await speicher.match(ereignis.request, { ignoreSearch: true });
  const frisch = fetch(ereignis.request.url, { cache: "no-cache" }).then(async antwort => {
    if (antwort.ok) await speicher.put(ereignis.request, antwort.clone());
    return antwort;
  });
  if (!bekannt) return frisch;
  ereignis.waitUntil(frisch.catch(() => {}));
  if (ereignis.request.mode !== "navigate") return bekannt;
  const antwort = await Promise.race([frisch.catch(() => {}), new Promise(weiter => setTimeout(weiter, 1500))]);
  return antwort?.ok ? antwort : bekannt;
}

// Tagesansichten frisch holen. Ist der Server nicht da, gilt der letzte Stand. Es bleiben höchstens 40 auf dem Gerät.
async function messwerte(anfrage) {
  const speicher = await caches.open(MESSWERTE);
  try {
    const antwort = await fetch(anfrage, { signal: AbortSignal.timeout(5000) });
    if (antwort.ok) {
      await speicher.put(anfrage, antwort.clone());
      const alle = await speicher.keys();
      if (alle.length > 40) await speicher.delete(alle.find(a => !a.url.endsWith("/verlauf.json")));
    }
    return antwort;
  } catch (fehler) {
    const bekannt = await speicher.match(anfrage);
    if (bekannt) return bekannt;
    throw fehler;
  }
}
