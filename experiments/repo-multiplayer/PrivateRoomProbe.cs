// Standalone source-level PUN 2 probe for an authorized Unity project.
// Not a patch for an existing compiled WebAssembly binary.
using System;
using System.Text.RegularExpressions;
using UnityEngine;
using Photon.Pun;
using Photon.Realtime;

public sealed class PrivateRoomProbe : MonoBehaviourPunCallbacks
{
    [SerializeField] private string ownRealtimeAppId;
    [SerializeField] private string fixedRegion = "us";
    [SerializeField] private string roomCode = "";
    private string status = "Disconnected";

    public void Connect()
    {
        if (PhotonNetwork.IsConnected) { status = "Already connected"; return; }
        if (!Guid.TryParse(ownRealtimeAppId, out var id) || id == Guid.Empty)
        { status = "Configure your own Photon PUN application first."; return; }
        var settings = PhotonNetwork.PhotonServerSettings.AppSettings;
        settings.AppIdRealtime = id.ToString();
        settings.AppVersion = "private-room-probe-v1";
        settings.UseNameServer = true;
        settings.Server = "";
        settings.Port = 0;
        settings.FixedRegion = fixedRegion;
        settings.Protocol = ExitGames.Client.Photon.ConnectionProtocol.WebSocketSecure;
        status = PhotonNetwork.ConnectUsingSettings() ? "Connecting..." : "Connection request rejected";
    }

    public void SetRoomCode(string value) { roomCode = (value ?? "").Trim().ToUpperInvariant(); }

    public void JoinPrivateRoom()
    {
        if (!PhotonNetwork.IsConnectedAndReady || PhotonNetwork.InRoom)
        { status = "Connect first and leave any existing room."; return; }
        if (!Regex.IsMatch(roomCode, "^[A-Z0-9]{12}$"))
        { status = "Use a shared 12-character random room code."; return; }
        var options = new RoomOptions { MaxPlayers = 2, IsVisible = false, IsOpen = true };
        status = PhotonNetwork.JoinOrCreateRoom("probe-" + roomCode, options, TypedLobby.Default)
            ? "Joining..." : "Room request rejected";
    }

    public void LeaveRoom() { if (PhotonNetwork.InRoom) PhotonNetwork.LeaveRoom(); }
    public override void OnConnectedToMaster() { status = "Connected to private test app"; }
    public override void OnJoinedRoom() { RefreshStatus(); }
    public override void OnPlayerEnteredRoom(Player player) { RefreshStatus(); }
    public override void OnPlayerLeftRoom(Player player) { RefreshStatus(); }
    public override void OnLeftRoom() { status = "Left room"; }
    public override void OnDisconnected(DisconnectCause cause) { status = "Disconnected: " + cause; }
    public override void OnJoinRoomFailed(short code, string message) { status = "Join failed: " + code; }
    public override void OnCreateRoomFailed(short code, string message) { status = "Create failed: " + code; }
    private void RefreshStatus() { status = "Room occupants: " + PhotonNetwork.CurrentRoom.PlayerCount + "/2"; }
    public string Status { get { return status; } }
}
