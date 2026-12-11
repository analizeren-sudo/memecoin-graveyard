@echo off
REM Sets the username and password for the private /admin panel.
REM They are stored only as Cloudflare secrets. Nothing is written to disk.
cd /d "%~dp0"
echo.
echo === Admin login for memecoin-graveyard.pages.dev/admin ===
echo Type a USERNAME and press Enter:
call npx -y wrangler@4 pages secret put ADMIN_USER --project-name memecoin-graveyard
echo.
echo Type a strong PASSWORD (12+ characters) and press Enter:
call npx -y wrangler@4 pages secret put ADMIN_PASS --project-name memecoin-graveyard
echo.
echo Removing the old link-key (if it asks, type y and press Enter)...
call npx -y wrangler@4 pages secret delete ADMIN_KEY --project-name memecoin-graveyard 2>nul
echo.
echo === Updating the stats database and deploying so the new login takes effect ===
call node scripts\setup-db.cjs
call npx -y wrangler@4 pages deploy dist --project-name memecoin-graveyard --branch main --commit-dirty=true
echo.
echo Done. Open https://memecoin-graveyard.pages.dev/admin and log in.
pause
