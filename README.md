# The Archive

A Pokémon playthrough record: living dex, Shadow Pokémon and their Heart Gauges, ribbon
planning across every generation, and VGC team building. Single-page app, no backend.

The interface is modelled on Pokémon Colosseum and XD: party plates that are green, or purple
for a Shadow Pokémon, and a colour for each kind of page. That colour is one number, `--h`,
set near the top of the stylesheet in `index.html`; everything on the page follows from it.

## Hosting it on GitHub Pages

1. Create a repository (public — Pages is free on public repos).
2. Upload every file in this folder to the repository root.
3. Settings → Pages → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`.
4. Wait a minute. Your app is at `https://<user>.github.io/<repo>/`.

Everything is relative, so it works from a subdirectory.

## Moving from another host

Browser storage is per-origin, so a new URL starts empty. Before you switch:

1. On the device with the freshest data, open the old site.
2. Settings → **↑ Push** (or Export JSON as a backup).
3. On the new URL, Settings → **Sync settings**, enter the same token and gist ID, **↓ Pull**.

## Keeping two devices in step

With automatic sync on, a device checks the gist when it opens and every minute after that,
and sends its own changes a few seconds after you stop editing. Changes made on both devices
are merged. You are only asked when both changed the same thing, and whatever you don't pick
is kept: this device's copy under Settings → **Restore copy**, the cloud's in the gist's
revisions.

Open the app once on every device after an update. A device still running a version from
before December 2026 overwrites the gist without looking.

## Updating

Upload the changed files, or merge the branch that holds them. Devices pick the new page up
the next time they open online; Settings → **Check for updates** says whether they have.
`BUILD`, near the top of `sw.js` and in `index.html`, is the version shown in Settings. Change
it in both when you publish; it has to change when an icon or the manifest does.

## Tests

    npm install --no-save playwright && npx playwright install chromium
    node tests/run.js

They open the app in a browser against stand-ins for GitHub, PokéAPI and Smogon, so they need
no token and send nothing. `node tests/run.js sync undo` runs only the tests with those words
in their name.

## Files

- `index.html` — the whole app, data included, one record per line
- `manifest.webmanifest`, `icon-*.png` — installability
- `balls/` — ball art kept with the app rather than on Imgur; list a new one in `sw.js` so it works offline
- `sw.js` — offline shell and sprite cache
- `tests/` — the tests; the app doesn't need them to run
- `tools/` — rebuild the icons with: node tools/build-icons.js. Give new art new file names: Chrome only updates an installed icon when its address changes
