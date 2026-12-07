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
