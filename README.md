# The Archive

A Pokémon playthrough record: living dex, ribbon planning across every generation,
and VGC team building. Single-page app, no backend.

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

## Files

- `index.html` — the whole app, data included
- `manifest.webmanifest`, `icon-*.png` — installability
- `sw.js` — offline shell and sprite cache
