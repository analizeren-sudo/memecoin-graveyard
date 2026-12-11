@echo off
REM One-click deploy to Cloudflare Pages. Run by double-clicking.
cd /d "%~dp0"
echo.
echo === 1/3  Cloudflare login (a browser tab opens, click Allow) ===
call npx -y wrangler@4 whoami | find "You are logged in" >nul || call npx -y wrangler@4 login
echo.
echo === 2/3  Project, stats database + secrets (read from .dev.vars, never printed) ===
call npx -y wrangler@4 pages project create memecoin-graveyard --production-branch main 2>nul
call node scripts\setup-db.cjs
call npx -y wrangler@4 pages secret bulk .dev.vars --project-name memecoin-graveyard
echo.
echo === 3/3  Deploy ===
call npx -y wrangler@4 pages deploy dist --project-name memecoin-graveyard --branch main --commit-dirty=true
echo.
echo Done. The https://...pages.dev link above is your live site.
pause
