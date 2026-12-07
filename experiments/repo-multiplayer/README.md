# R.E.P.O. multiplayer research (not playable)

This isolated branch copies Study-v9's diagnostic code, not the commercial game files. Production main and R2 are untouched.

The `reference` directory contains the MIT-licensed upstream desktop Plugin.cs and its license from https://github.com/1A3Dev/REPO-PhotonServerSettings (master). Reference only: it is not a WebGL plugin and must not be built into a web site. It is not a complete standalone copy of the upstream mod project.

`PrivateRoomProbe.cs` is an original, independent two-player room test for an authorized Unity project with PUN 2. It does not change the existing game or Steam authentication. It requires an independently configured Photon PUN application, a fresh Unity scene, and UI buttons connected to Connect, SetRoomCode, JoinPrivateRoom, and LeaveRoom. Build for WebGL, use the same region and shared random 12-character code in two browsers. Verify occupancy and disconnect callbacks. Private here means unlisted, not an access-control guarantee. No original game backend or credentials should be used. The probe has not been compiled or executed.

Previous audits confirmed nontrivial bodies for Photon connection, room and serialization methods, but also Steam lobby and authentication dependencies. Integrating the probe into the actual game would require an authorized compatible project and game-specific lobby/identity/scene integration. No binary patch or multiplayer capability has been demonstrated. Do not deploy this branch as a production game.

## Browser-only transport test

`browser-room-test.html` exercises the official Photon Realtime JavaScript API independently of Unity. Use your own Realtime test application and the official SDK from https://www.photonengine.com/sdks (select its `lib/Photon-Javascript_SDK.min.js`). Open the HTML on a separate local or approved HTTPS test origin, not on the production Study-v9 origin. In two browsers use the same App ID, region and generated room code; verify both see 2/2 and receive each other's test event. No game files or original game backend are needed. A successful result would validate only the independent browser transport, not R.E.P.O.'s Unity networking or gameplay. Rooms are unlisted, not authenticated private rooms. The real Photon connection has not been tested; do not use secret keys or the game's own App IDs.

API: https://doc-api.photonengine.com/en/javascript/current/Photon.LoadBalancing.LoadBalancingClient.html

## Verified results (December 7, 2026)

- [Photon test #3](https://github.com/ilovegames195/Study-v9/actions/runs/47849136864): two independent Node SDK clients connected in region `us` using alternative ports, created/joined one room and exchanged events both ways. This does not establish Unity or browser compatibility.
- [Game transport audit #5](https://github.com/ilovegames195/Study-v9/actions/runs/47849589326): `ExitGames.Client.Photon.PhotonClientWebSocket` has mapped Connect, Send, Receive and Disconnect methods. Bounded direct-call traversal did not identify a browser WebSocket interface from these methods; indirect calls and depth limits leave the result inconclusive.
- The published JavaScript framework contains Emscripten SOCKFS and generic WebSocket construction, but no named Photon-specific WebSocket bridge was identified. Generic socket emulation is not evidence of a Photon-compatible transport.
- The original lobby flow invokes Steam lobby creation and Steam authentication. The existing compiled build has not been modified and no commercial game files have been published.

Next integration gate: obtain an authorized compatible Unity project or supported WebGL mod interface from the port maintainer; configure the independently owned Photon application and supported WebGL transport at source level, implement game-specific room/identity integration with legitimate authentication, then verify scene loading, spawning and synchronization with two actual browser clients. Another successful static scan alone would not satisfy this gate.

## Alternative: reconstruct an authorized project and rebuild
Reference: https://github.com/Dobutsu/repo-quest-vr — its documented pipeline exports a user's own installed Steam game using AssetRipper, prepares a Unity project and builds an Android APK. It is a GPL-3.0 Android/VR project, not a ready WebGL port. Do not reuse its Android Steam shim or ask users to enter Steam credentials into a third-party browser page. No upstream code or assets from that project have been copied here.

The published port's generic JS socket code and compiled Photon methods are not a verified Unity WebGL transport. PUN's supported WebGL configuration is documented at https://doc.photonengine.com/pun/current/getting-started/initial-setup.

Added `unity-editor/RepoWebGLReadiness.cs`: copy into Assets/Editor of a separate authorized compatible Unity project. Run Tools > REPO Web Experiment > Check WebGL readiness to inventory Unity version, WebGL module, enabled scenes, Photon types, JavaScript native bridges and plugin compatibility flags. It makes no networking calls and does not modify authentication or project settings. The optional batch entry point RepoWebGLReadiness.BuildLocal requires REPO_WEBGL_AUTHORIZED_PROJECT=yes and REPO_WEBGL_LOCAL_OUTPUT set to a separate empty absolute local directory. This creates a development WebGL build using existing scenes and settings, not a multiplayer patch; review settings and legitimate service integration before running the build in a browser. Do not publish game content. The script has not been compiled because no compatible Unity project or editor is available in this environment. No existing game or production site changes.

## Preferred editor reconstruction route (December 7, 2026)

Found a game-specific Unity Project Patcher: https://github.com/Kesomannen/unity-repo-project-patcher (package 0.2.0, GPL-3.0, documented Unity 2022.3.21f1, built-in render pipeline). It reconstructs an editor project locally from a player's own compatible installed game and explicitly restricts the resulting game files to personal use. Do not commit the reconstructed assets or build output.

Verified upstream files:
- README.md: installation and editor workflow.
- package.json: editor version and package name.
- Editor/RepoWrapper.cs: opens Main scene; adds ES3, Photon assembly definition and shader replacement steps.
- Editor/GeneratePhotonAssembliesStep.cs: creates separate assembly definitions for Photon Realtime, PUN, Voice and related reconstructed scripts.
- Repo_UnityProjectPatcherSettings.asset: lists desktop-specific Steamworks, audio, Opus and WebRTC DLLs among required inputs. This is evidence of remaining WebGL blockers, not a working browser build.

For an authorized personal reconstruction, use a separate Unity 2022.3.21f1 built-in pipeline project with WebGL support and the upstream packages following their documented installation order:
1. https://github.com/nomnomab/unity-project-patcher.git
2. https://github.com/nomnomab/unity-project-patcher-bepinex.git (optional desktop editor wrapper; not a WebGL runtime)
3. https://github.com/Kesomannen/unity-repo-project-patcher.git

Use the tool window Tools > Unity Project Patcher > Open Window, point it at a compatible locally installed copy, and verify editor import and Main scene locally. Compatibility with the user's installed game version is unknown. In a separate authorized project copy, run the existing RepoWebGLReadiness editor tool. Review native dependencies and supported legitimate Steam/identity integration before attempting a WebGL build. The independent Photon room probe has already validated the test application; the actual game integration remains unverified. No source assets, binaries, or credentials have been added. No Unity build was run.
