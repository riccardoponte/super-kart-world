# SUPER KART WORLD

Kart racer 3D nel browser, in stile Mario Kart 8 Deluxe. Fatto con Three.js, TypeScript e Vite. Piste, kart, texture e suoni sono generati dal codice: 24 piloti, 4 piste, 7 modalità, split-screen locale per 2–4 giocatori. Non serve la connessione internet dopo l'installazione.

3D browser kart racer in the style of Mario Kart 8 Deluxe. Built with Three.js, TypeScript and Vite. Tracks, karts, textures and sounds are generated in code: 24 drivers, 4 tracks, 7 modes, local split-screen for 2–4 players. No internet connection is needed after installation.

---

## 🇮🇹 Italiano

### Requisiti

- **Node.js 20.19 o superiore** (oppure **22.12 o superiore**). Consigliato Node 22 o 24.
- **npm** (arriva con Node.js).
- Un browser recente con **WebGL 2**: Chrome, Edge, Firefox o Safari.
- **Consigliato:** una scheda grafica con accelerazione hardware.

### Avvio rapido

**Windows:** fai doppio clic su `Avvia_MarioKart.bat`.
**macOS / Linux:** esegui `Avvia_MarioKart.command` (al primo avvio: `chmod +x Avvia_MarioKart.command`).

Lo script installa le dipendenze (se mancano), avvia il server e apre il browser su <http://localhost:5173>. Lascia aperta la finestra del server mentre giochi: chiudendola si chiude il gioco.

**A mano, da terminale:**

```bash
npm install
npm run dev
```

Poi apri <http://localhost:5173>.

### Comandi principali

| Comando | Cosa fa |
| --- | --- |
| `npm install` | Installa le dipendenze (Three.js, Vite, TypeScript). |
| `npm run dev` | Avvia il gioco in sviluppo su <http://127.0.0.1:5173>. |
| `npm run build` | Controlla i tipi TypeScript e crea la versione di produzione in `dist/`. |
| `npm run preview` | Serve la versione di `dist/` su <http://127.0.0.1:4173>. |

### Come giocare

#### Comandi (tastiera)

| Azione | Tasti |
| --- | --- |
| Accelera | `W` o `↑` |
| Frena / retromarcia | `S` o `↓` |
| Sterza a sinistra | `A` o `←` |
| Sterza a destra | `D` o `→` |
| Derapa / salta | `Spazio` o `Shift` |
| Usa oggetto | `E` o `X` |
| Guarda indietro | `C` |
| Pausa | `P` o `Esc` |
| Riporta il kart in pista | `R` |
| Audio on/off | `M` |

- **Derapata con mini-turbo:** tieni premuto `Spazio` in curva. Rilascia dopo un momento per avere un piccolo turbo.
- **Controller:** funzionano fino a 4 gamepad (standard Xbox/PlayStation). I comandi si possono cambiare in **Impostazioni Comandi** nel menu.
- **Tastiera invertita?** Lo sterzo segue il kart: `A`/`←` gira a sinistra sullo schermo.

#### Modalità

| Modalità | Descrizione |
| --- | --- |
| Gran Premio | Coppa con 4 piste, punti e podio. |
| Corsa Singola (VS) | Una gara: scegli pista, giri, IA e oggetti. |
| Prova a Tempo | 3 funghi, fantasma e record personale. |
| Battaglia Palloncini | Arena con 12 piloti e 3 palloncini. |
| Free Roam | Isola a mondo aperto con monete nascoste. |
| Multiplayer Locale | Split-screen per 2, 3 o 4 giocatori sullo stesso schermo. |
| Gran Premio / altre coppe | Coppe Fungo, Fiore e Stella nel menu Gran Premio. |

#### Multiplayer locale

- Scegli **Multiplayer Locale**, il numero di giocatori (2–4), la pista, i giri (2–5), la cilindrata, la difficoltà IA e gli oggetti.
- Ogni giocatore sceglie un profilo comandi diverso: **Tastiera** oppure **Controller 1–4**.
- Con 2 giocatori lo schermo si divide in 2 metà; con 3 o 4 in 4 quadranti.
- Suggerimento: 1 tastiera + fino a 3 controller, oppure 4 controller.

### Salvataggi

Coppe, record, fantasma, sblocchi e comandi si salvano nel **`localStorage`** del browser. Per ripartire da zero, cancella i dati del sito dalle impostazioni del browser.

### Problemi comuni

- **"Node.js / npm non trovato":** installa Node.js da <https://nodejs.org> e riapri il terminale.
- **La porta 5173 è occupata:** chiudi l'altra copia del gioco, oppure avvia con `npm run dev -- --port 5174`.
- **Il gioco va a scatti:** la grafica si abbassa da sola se il computer è lento. Chiudi altre schede o programmi pesanti. Per il massimo delle prestazioni usa Chrome o Edge con l'accelerazione hardware attiva.
- **Schermo nero:** controlla che il browser supporti WebGL 2 e aggiorna i driver della scheda grafica.

### Struttura del progetto

| Cartella / file | Contenuto |
| --- | --- |
| `src/core/` | Gioco (`Game.ts`), gara e camera (`Race.ts`), input, rendering, salvataggi. |
| `src/tracks/` | Piste (`trackData.ts`), pista procedurale (`Track.ts`), scenografia. |
| `src/entities/` | Kart, modello del kart, oggetti, ostacoli, particelle, fantasma. |
| `src/physics/` | Fisica del kart. |
| `src/ai/` | Guida dell'IA. |
| `src/ui/` | Menu e HUD. |
| `src/data/` | Personaggi, componenti, oggetti. |
| `src/audio/` | Sintetizzatore dei suoni. |
| `index.html`, `vite.config.ts` | Pagina di avvio e configurazione di Vite. |

---

## 🇬🇧 English

### Requirements

- **Node.js 20.19 or later** (or **22.12 or later**). Node 22 or 24 is recommended.
- **npm** (it comes with Node.js).
- A recent browser with **WebGL 2**: Chrome, Edge, Firefox or Safari.
- **Recommended:** a graphics card with hardware acceleration.

### Quick start

**Windows:** double-click `Avvia_MarioKart.bat`.
**macOS / Linux:** run `Avvia_MarioKart.command` (first time only: `chmod +x Avvia_MarioKart.command`).

The script installs the dependencies (if missing), starts the server and opens the browser at <http://localhost:5173>. Keep the server window open while you play: closing it stops the game.

**By hand, from a terminal:**

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>.

### Main commands

| Command | What it does |
| --- | --- |
| `npm install` | Installs the dependencies (Three.js, Vite, TypeScript). |
| `npm run dev` | Starts the game in development mode at <http://127.0.0.1:5173>. |
| `npm run build` | Checks the TypeScript types and builds the production version in `dist/`. |
| `npm run preview` | Serves the `dist/` build at <http://127.0.0.1:4173>. |

### How to play

#### Controls (keyboard)

| Action | Keys |
| --- | --- |
| Accelerate | `W` or `↑` |
| Brake / reverse | `S` or `↓` |
| Steer left | `A` or `←` |
| Steer right | `D` or `→` |
| Drift / jump | `Space` or `Shift` |
| Use item | `E` or `X` |
| Look back | `C` |
| Pause | `P` or `Esc` |
| Put the kart back on track | `R` |
| Audio on/off | `M` |

- **Drift with mini-turbo:** hold `Space` in a curve. Release after a moment to get a small boost.
- **Gamepad:** up to 4 controllers (standard Xbox/PlayStation) work. You can change the keys in **Impostazioni Comandi** (Controls settings) in the menu.
- **Steering:** the kart steers as you see it: `A`/`←` turns left on screen.

#### Modes

| Mode | Description |
| --- | --- |
| Gran Premio (Grand Prix) | Cup with 4 tracks, points and podium. |
| Corsa Singola (VS) | A single race: choose track, laps, AI and items. |
| Prova a Tempo (Time Trial) | 3 mushrooms, ghost and personal record. |
| Battaglia Palloncini (Balloon Battle) | Arena with 12 drivers and 3 balloons. |
| Free Roam | Open-world island with hidden coins. |
| Multiplayer Locale (Local Multiplayer) | Split-screen for 2, 3 or 4 players on the same screen. |

#### Local multiplayer

- Choose **Multiplayer Locale**, the number of players (2–4), the track, the laps (2–5), the engine class, the AI difficulty and the items.
- Each player picks a different control profile: **Tastiera** (keyboard) or **Controller 1–4**.
- With 2 players the screen is split in 2 halves; with 3 or 4 players in 4 quarters.
- Tip: 1 keyboard + up to 3 controllers, or 4 controllers.

### Saves

Cups, records, ghosts, unlocks and controls are saved in the browser's **`localStorage`**. To start from zero, clear the site data in the browser settings.

### Common problems

- **"Node.js / npm not found":** install Node.js from <https://nodejs.org> and reopen the terminal.
- **Port 5173 is busy:** close the other copy of the game, or start with `npm run dev -- --port 5174`.
- **The game is slow:** the graphics quality drops by itself on slow computers. Close other tabs or heavy programs. For best performance use Chrome or Edge with hardware acceleration on.
- **Black screen:** check that the browser supports WebGL 2 and update the graphics card drivers.

### Project structure

| Folder / file | Content |
| --- | --- |
| `src/core/` | Game (`Game.ts`), race and camera (`Race.ts`), input, rendering, saves. |
| `src/tracks/` | Tracks (`trackData.ts`), procedural track (`Track.ts`), scenery. |
| `src/entities/` | Kart, kart model, items, obstacles, particles, ghost. |
| `src/physics/` | Kart physics. |
| `src/ai/` | AI driving. |
| `src/ui/` | Menus and HUD. |
| `src/data/` | Characters, parts, items. |
| `src/audio/` | Sound synthesizer. |
| `index.html`, `vite.config.ts` | Entry page and Vite configuration. |
