# Notes for coding agents

- Vanilla ES modules, no build step, nothing loaded from another origin (but
  street photos, and Google in `streetview.html` for who chose it). The CSP is
  in `server/main.go`.
- Every text is in place, in Dutch and English: `T('nl', 'en')`.
- `web/js/engine/` and `web/js/ble/parse.js` know no DOM and are unit-tested.
- A new file in `web/` goes into the list in `web/sw.js` (a test checks it).
- On the bike: targets of 44 px or more, text contrast 4.5. `test/ui/audit.mjs`
  measures it at four sizes; run it after a change to a screen, in the
  default look (Colour, `retro`), which it uses without `THEME`.
- Colours are the variables of the three looks at the top of
  `web/css/app.css`, not written into a screen.
- A change of a formula changes `docs/physics.md`; of a message, `docs/server.md`.
- `make test`; browser checks `make ui`.
