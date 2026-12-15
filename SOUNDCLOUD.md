# SoundCloud product demos

Product pages can offer an optional SoundCloud track or playlist alongside the existing audio demo. Playlists are configured for SFXS 2, NOIZE 2, ENIGMA 2, BLEEPS 2, SPACE 2, TECTONIC 2 and HORROR 2.

Set `soundCloudUrl` on an entry in `src/lib/products.ts` to its confirmed public canonical SoundCloud track or playlist URL (without query parameters). Remove the field to hide the player. The player validates the URL shape but cannot confirm the item is available or public.

The player loads automatically, with browser lazy loading, and does not autoplay. A direct link remains available if the embed is unavailable. Loading the player connects to SoundCloud; the privacy page describes that connection. Check the playlist, its tracks and their visibility in SoundCloud before adding a URL, and review the site build and pages before deployment.

The earlier SoundCloud preparation worktree contains the catalogue inventory and upload workflow in `SOUNDCLOUD-CATALOGUE.md`, `SOUNDCLOUD-PLAYLISTS.md` and `SOUNDCLOUD.md`.
