@echo off
cd /d "%~dp0"
echo Starting Pixel Shooting Adventure at http://localhost:5173
start "" "http://localhost:5173"
npm run serve
