# Faltschachtel-Generator (Web-App)



## [Hier geht's zum Generator](https://hellodosi.github.io/faltschachtel-generator/)



Ein 100 % clientseitiger, parametrischer **Faltschachtel-Generator** direkt im Browser — gehostet über **GitHub Pages**, ohne Server-Backend.

## Features

* **Vollständig parametrisierbar:** Länge, Breite, Höhe, Daumenloch, Einstecklasche, Klebeflächen \& Winkel, Materialdicke, Eckenradius (in `mm`, `cm` oder `inch`).
* **Optionales Sichtfenster auf der Vorderseite** (gegenüber dem Daumenloch) mit automatischer Sicherheitsbegrenzung, damit rundherum genug Rand für alle Klebelaschen und Nuten bleibt.
* **Automatische Bodenlaschen:**

  * Papier/Plotter: jeweils 50 % der Bodenbreite (verdoppelt den Boden vollständig).
  * 3D-Druck: einheitlich wie die normale Klebefläche.
* **Automatische Seiten- \& Druckbett-Aufteilung:** Presets für A4, A3, A5, gängige 3D-Druckbetten (`180×180` bis `300×300`) und benutzerdefinierte Größen. Passt die Vorlage nicht auf eine Seite, wird sie automatisch (inkl. 90°-Drehung) aufgeteilt und erhält an jeder Trennstelle zusätzliche **Trenn-Klebelaschen**.
* **Direkte Exporte im Browser:**

  * **PDF (1:1):** Mehrseitig in exakten Millimetern inkl. Schnitt-/Falzlinien und 50-mm-Kontrollmaßstab.
  * **SVG (Plotter/Laser):** Farblich getrennte Layer (`#cut` in Rot, `#fold` in Blau), bei mehreren Teilen als ZIP.
  * **STL \& 3MF (3D-Druck):** 100 % wasserdichte Manifold-Meshes (via `manifold-3d` WASM) mit **0,2 mm Filmscharnier-Falzkanten** (`V-Nut` oder `Flachnut`) sowie optionalen **supportfreien 3D-Klebenuten** am Gegenstück.

## Lokale Entwicklung

```bash
npm install
npm run dev
```

## Build \& Deployment (GitHub Pages)

Der Workflow in `.github/workflows/deploy.yml` baut und veröffentlicht die App automatisch bei jedem Push auf `main`.
In den Repository-Einstellungen unter **Settings → Pages → Build and deployment** einfach als Source **GitHub Actions** auswählen.

