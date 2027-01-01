# Notes for AI agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) first: its rules hold for you. This
is what an agent does beyond them.

## The request

- **Keep to the owner's words.** Do what was asked, no more. When a request
  is unclear, or two parts of it pull apart, ask before you build.
- **An example explains; it is not a spec.** When the owner says how
  something goes in real life, make the model behave that way; do not turn
  the example into a new rule on top of what is there.
- **Simplify; do not stack.** When something behaves wrong, find the rule or
  model that makes it so and change that, rather than add a correction over
  it. Fewer settings and special cases, not more.
- **One place of truth.** A number, a list or a text lives in one place (a
  constant, `web/js/words.js`, a doc), and the rest use it or point to it.
  A name is explained by the comment at its code, once; a doc does not copy
  that or list a file's exports, but names the file. Code that follows a doc
  names it: `docs/physics.md, "Racing"`.

## The work

- **Check before claiming.** Read the code, run it or measure before you
  write that something is so, in a doc, a comment, a commit or a report.
  What you did not check, say you did not.
- **Run the tests that cover a change, and say which.** `make test` always;
  for a screen its check in `test/ui/` and `node test/ui/audit.mjs`; for the
  3D world `make views`, and look at what changed in its report. While
  working, the quick tests of what you touch; on the last commit, all of
  them once. Report which ran, what they found, and what you did not run and
  why.
- **Scratch outside the repository.** Screenshots, downloads, notes and
  scratch files go in a folder of your own outside the checkout
  (`node test/ui/audit.mjs /tmp/shots`), never into a commit.
- **Never commit** a secret, token or key, not even one given in a request,
  nor a rider's data or images downloaded to look at (street photos, map
  tiles).
- **Only when asked**: `make image`, `make install` and `make deploy`, which
  build and restart the server on this machine; a push; a tag (`v*`
  publishes the image, `ios-v*` sends the app to TestFlight); anything in
  another repository.
- **Beside other agents**, work in a worktree of your own and never change
  another's checkout or branch. Run `make dev` and the checks from the
  worktree's root, so they serve its `web/`. `INDOOR_TOURIST_UI_PORT` moves a
  browser check off port 18111; it takes that port and the two above it.
