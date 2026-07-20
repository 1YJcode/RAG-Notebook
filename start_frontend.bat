@echo off
cd /d "%~dp0front"
npm run dev -- --host 127.0.0.1 --port 3000
pause
