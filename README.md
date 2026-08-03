# Stevie's Burgers Website

A fast, responsive single-page website for **Stevie's Burgers** — organic, healthy smash burgers made with 100% grass-fed beef.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | All page content and structure |
| `styles.css` | Styling and responsive layout |
| `script.js` | Mobile nav, contact form validation, footer year |
| `arcade/seniors-space-playground/` | Seniors Space Playground game (Stevie's Arcade) |

## Preview locally

Just open `index.html` in your browser. Or run a local server:

```bash
# Python 3
python -m http.server 8000
# then visit http://localhost:8000
```

## Deploy to steviesburgers.com

This is a static site, so hosting is simple and cheap (often free):

1. **Netlify / Vercel / Cloudflare Pages** — drag-and-drop the folder or connect this git repo, then point your `steviesburgers.com` domain at it in the host's DNS settings.
2. **GitHub Pages** — push this repo to GitHub, enable Pages in Settings, and add your custom domain.
3. **Traditional web host** — upload `index.html`, `styles.css`, and `script.js` to your `public_html` (or web root) folder via FTP.

## Stevie's Arcade

The site includes an **Arcade** section (`#arcade`) with browser games:

- [Seniors Space Playground](arcade/seniors-space-playground/) — gentle Galaga remake

After deploy, play at `https://steviesburgers.com/arcade/seniors-space-playground/`.

## Customize

- **Menu items & prices** — edit the `#menu` section in `index.html`.
- **Address, hours, phone, email** — edit the `#visit` section in `index.html`.
- **Colors** — change the CSS variables at the top of `styles.css` (`:root`).
- **Photos** — the current design is text/emoji based. To add real photos, drop images in an `images/` folder and reference them in `index.html`.
- **Arcade games** — add a card in the `#arcade` section and drop game files under `arcade/`.

## Make the contact form actually send

Right now the form validates and shows a confirmation but does **not** send anything. To make it work, connect it to a form backend (no server code needed):

- [Formspree](https://formspree.io) — set the `<form>` `action` to your Formspree endpoint and `method="POST"`.
- [Netlify Forms](https://docs.netlify.com/forms/setup/) — add `netlify` to the `<form>` tag if hosting on Netlify.

## To-do / ideas

- Add real food photography
- Add an online ordering link (e.g. Toast, Square, DoorDash)
- Add nutrition / sourcing page for transparency
