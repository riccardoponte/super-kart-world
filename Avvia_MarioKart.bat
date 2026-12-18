@echo off
setlocal
cd /d "%~dp0"
title SUPER KART WORLD - Server di gioco (CHIUDENDO QUESTA FINESTRA SI CHIUDE IL GIOCO)

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo ERRORE: Node.js / npm non trovato.
  echo Installa Node.js da https://nodejs.org e riprova.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installazione delle dipendenze in corso ^(npm install^)... attendi.
  call npm install
  if errorlevel 1 (
    echo.
    echo ERRORE durante npm install. Controlla la connessione e riprova.
    pause
    exit /b 1
  )
)

rem Finestra informativa minimizzata: chiudendola si chiude anche il gioco.
start "" /min cmd /c "title SUPER KART WORLD & echo  SUPER KART WORLD e' in esecuzione. & echo  CHIUDENDO QUESTA FINESTRA SI CHIUDE IL GIOCO. & echo  Lascia questa finestra aperta mentre giochi. & pause >nul & taskkill /f /im node.exe >nul 2>nul"

echo.
echo  SUPER KART WORLD - avvio del server Vite...
echo  Il gioco si aprira' nel browser su http://localhost:5173
echo  CHIUDENDO QUESTA FINESTRA SI CHIUDE IL GIOCO.
echo.
call npm run dev -- --open --strictPort --host 127.0.0.1 --port 5173

echo.
echo Server fermato. Chiudi questa finestra per uscire.
pause
