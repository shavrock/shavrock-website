# Shavrock.com

The official website of the Baltimore rock band **Shavrock**.

- **Edit the site:** go to `/admin` (e.g. https://shavrock.com/admin) and sign in.
- **Content** lives in `content/*.json` (pages & widgets, tour dates, photos, merch, settings).
- **Photos** live in `uploads/`.
- **Publishing:** every save to `main` runs `.github/workflows/deploy.yml`, which builds the site with `node build.mjs` (no packages needed) and publishes it to GitHub Pages. It also rebuilds daily so past shows roll off.

Local preview (optional): `node build.mjs` then open `_site/index.html` with any static server, e.g. `npx serve _site`.
