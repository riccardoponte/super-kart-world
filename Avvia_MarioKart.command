#!/usr/bin/env bash
# SUPER KART WORLD - launcher per macOS / Linux
cd "$(dirname "$0")" || exit 1

if ! command -v npm >/dev/null 2>&1; then
  echo ""
  echo "ERRORE: Node.js / npm non trovato. Installa Node.js da https://nodejs.org e riprova."
  echo ""
  read -r -p "Premi Invio per uscire..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installazione delle dipendenze in corso (npm install)... attendi."
  if ! npm install; then
    echo ""
    echo "ERRORE durante npm install. Controlla la connessione e riprova."
    read -r -p "Premi Invio per uscire..."
    exit 1
  fi
fi

URL="http://localhost:5173"
(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$URL" >/dev/null 2>&1
  elif command -v python3 >/dev/null 2>&1; then
    python3 -m webbrowser "$URL" >/dev/null 2>&1
  fi
) &

echo ""
echo "  SUPER KART WORLD - avvio del server Vite..."
echo "  Il gioco si aprira' nel browser su $URL"
echo "  CHIUDENDO QUESTA FINESTRA (o con Ctrl+C) SI CHIUDE IL GIOCO."
echo ""

cleanup() {
  echo ""
  echo "Server fermato. A presto!"
  exit 0
}
trap cleanup INT TERM

npm run dev -- --open=false --strictPort --host 127.0.0.1 --port 5173
