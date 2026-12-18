@echo off
REM ARIA · doble clic: revisa el entorno, arranca BACKEND + FRONTEND y abre el navegador
cd /d "%~dp0"
call npm start
pause
