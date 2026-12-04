# Study-v9 integration and testing notes

## Current status

- Terraria: private runtime and personal Content archive tested by the owner on their PC. Importing a desktop-generated world worked around a generation freeze. Multiplayer, cross-device saves, and managed-device compatibility are not established.
- Private vault: authenticated storage, separate Terraria asset / Terraria save / Stardew archive slots. Test each new slot with a harmless text file before storing personal backups. An upload replaces that slot; do not upload on multiple devices at once. Keep independent copies of important files.
- Library: 28 project cards, local favorites and recently opened history. The author-hosted Fallout and other embedded launchers are trials, not self-hosted integrations.
- Password changes: require the current password; the server verifies it, hashes the new password with a fresh salt, and ends the session. No password recovery. Do not rotate ACCOUNT_CONFIG pepper without an account migration plan.
- Use only legally obtained personal files where the game license permits backup or use. Do not share game data across accounts, publish R2, or embed credentials in source. Use devices/networks where gaming is permitted.

## Next technical steps

### Fallout: New Vegas
Reference: https://github.com/SgtMetz/fnv-web-recomp
The upstream server indexes original files by lowercase paths and includes a filesystem API. A self-hosted integration needs a compatible per-user runtime and storage layer that supplies file metadata and reads portions of large files. A single 1 GiB TAR upload is not sufficient for the full installation. Do not reuse another player's assets or assume that a port code license grants game rights. No new Fallout runtime was installed.

### Stardew Valley
Reference: https://github.com/degloved-net/stardew-wasm
The browser loader fetches chunked Content.tar and optional ContentAudio.tar and initializes the .NET runtime. Private archive storage exists, but the runtime, exact asset version, and authorized personal-asset import have not been verified. A compatible authorized runtime is required before connecting it to the storage API. No commercial content was mirrored.

### Terraria
Reference: https://github.com/MercuryWorkshop/terraria-wasm/issues/8
World creation has an upstream crash report. Keep existing worlds backed up, and use the file manager to export/import saves manually. For multiplayer, browser networking differs from native TCP networking; verify the upstream supported transport and dedicated server interoperability before exposing any service. No relay or multiplayer configuration was deployed. Do not clear browser storage before exporting saves.

### Performance
Keep authenticated runtime and player asset responses private/no-store until a cache strategy has been tested for account isolation. Browser runtime features and frame timing need measurements on actual target hardware. No browser speedup is claimed.

## Test checklist
1. Confirm latest Cloudflare deployment succeeded.
2. Open homepage and test favorites, search, recent history, and return navigation.
3. Sign in and verify existing Terraria archive still appears. Do not replace it with test.txt.
4. Try a harmless archive in each new storage slot and verify restored contents.
5. Test password changes on a disposable invited account; old password should fail, new one should work, and existing archive should remain.
6. Launch Terraria and verify existing world opens; back up character/world before further experiments.
7. Verify external launcher compatibility separately; never enter site account credentials in an external game frame.

Changes in source are not proof of deployment or gameplay. 
