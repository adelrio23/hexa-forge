# Hexa Forge (`com.riverdevelopment.hexaforge`)

Original 3D Hexa Stack & Merge iOS puzzle game with **Molten Anvil Combos**.

- **Web Core:** Vanilla HTML5 Canvas + ES Modules (`src/`)
- **Native Shell:** Capacitor 9 + SPM (`ios-app/`) + `@capacitor-community/admob` 9.1 + Native Swift StoreKit 2 (`StoreKitPlugin.swift`)
- **CI:** Codemagic M2 (`codemagic.yaml`, manual trigger only)

## Commands
- `npm run build` — syntax check + sync `src/` to `ios-app/www/`
- `npm test` — run deterministic engine, Molten Anvil Combo, and 30-level + 7-daily solvability tests
- `npm run qa:visual` — render 1024×1024 app icon + capture 6.9" iPhone & 13" iPad Playwright QA screenshots (0 console errors)
