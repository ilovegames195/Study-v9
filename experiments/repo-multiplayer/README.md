# R.E.P.O. multiplayer research (not playable)

This isolated branch copies Study-v9's diagnostic code, not the commercial game files. Production main and R2 are untouched.

The `reference` directory contains the MIT-licensed upstream desktop Plugin.cs and its license from https://github.com/1A3Dev/REPO-PhotonServerSettings (master). Reference only: it is not a WebGL plugin and must not be built into a web site. It is not a complete standalone copy of the upstream mod project.

`PrivateRoomProbe.cs` is an original, independent two-player room test for an authorized Unity project with PUN 2. It does not change the existing game or Steam authentication. It requires an independently configured Photon PUN application, a fresh Unity scene, and UI buttons connected to Connect, SetRoomCode, JoinPrivateRoom, and LeaveRoom. Build for WebGL, use the same region and shared random 12-character code in two browsers. Verify occupancy and disconnect callbacks. Private here means unlisted, not an access-control guarantee. No original game backend or credentials should be used. The probe has not been compiled or executed.

Previous audits confirmed nontrivial bodies for Photon connection, room and serialization methods, but also Steam lobby and authentication dependencies. Integrating the probe into the actual game would require an authorized compatible project and game-specific lobby/identity/scene integration. No binary patch or multiplayer capability has been demonstrated. Do not deploy this branch as a production game.
