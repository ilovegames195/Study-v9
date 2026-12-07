// Independent two-browser PUN 2 test. Use only in an empty, authorized Unity scene.
// Install the official WebGL-capable PUN SDK. Not an in-game mod or game asset.
using System;
using System.Text.RegularExpressions;
using UnityEngine;
using Photon.Pun;
using Photon.Realtime;
using ExitGames.Client.Photon;

public sealed class PrivateRoomProbe : MonoBehaviourPunCallbacks, IOnEventCallback
{
    [SerializeField] private string ownRealtimeAppId = "";
    [SerializeField] private string fixedRegion = "us";
    [SerializeField] private string roomCode = "";
    private string status = "Disconnected";
    private string pending;
    private float sentAt;
    private int received, acknowledgments;
    private const byte Ping = 71, Ack = 72;

    public void Connect()
    {
        if (PhotonNetwork.IsConnected || PhotonNetwork.OfflineMode) return;
        if (!Guid.TryParse(ownRealtimeAppId.Trim(), out var id) || id == Guid.Empty)
        { status = "Enter your own test application ID."; return; }
        var settings = new AppSettings {
            AppIdRealtime = id.ToString(), AppVersion = "study-unity-probe-v2",
            UseNameServer = true, FixedRegion = fixedRegion,
            Protocol = ConnectionProtocol.WebSocketSecure
        };
        status = PhotonNetwork.ConnectUsingSettings(settings) ? "Connecting..." : "Connection request rejected";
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

    public void SendProbe()
    {
        if (!PhotonNetwork.InRoom || PhotonNetwork.CurrentRoom.PlayerCount != 2 || pending != null) return;
        pending = Guid.NewGuid().ToString("N");
        sentAt = Time.realtimeSinceStartup;
        if (!PhotonNetwork.RaiseEvent(Ping, pending, new RaiseEventOptions { Receivers = ReceiverGroup.Others }, SendOptions.SendReliable))
        { pending = null; status = "Send rejected"; }
        else status = "Waiting for peer acknowledgment...";
    }
    public void OnEvent(EventData e)
    {
        if (!PhotonNetwork.InRoom || e.Sender == PhotonNetwork.LocalPlayer.ActorNumber || !(e.CustomData is string token)) return;
        if (!Guid.TryParseExact(token, "N", out _)) return;
        if (e.Code == Ping) {
            received++;
            PhotonNetwork.RaiseEvent(Ack, token, new RaiseEventOptions { TargetActors = new[] { e.Sender } }, SendOptions.SendReliable);
        } else if (e.Code == Ack && token == pending) {
            acknowledgments++;
            status = "PASS: peer acknowledged in " + Mathf.RoundToInt((Time.realtimeSinceStartup-sentAt)*1000) + " ms";
            pending = null;
        }
    }
    private void Update()
    {
        if (pending != null && Time.realtimeSinceStartup-sentAt > 15f)
        { pending = null; status = "Peer acknowledgment timed out."; }
    }
    public void LeaveRoom() { if (PhotonNetwork.InRoom) PhotonNetwork.LeaveRoom(); }
    public override void OnConnectedToMaster() { status = "Connected to private test app"; }
    public override void OnJoinedRoom() { received=0; acknowledgments=0; pending=null; RefreshStatus(); }
    public override void OnPlayerEnteredRoom(Player player) { RefreshStatus(); }
    public override void OnPlayerLeftRoom(Player player) { pending=null; RefreshStatus(); }
    public override void OnLeftRoom() { pending=null; status = "Left room"; }
    public override void OnDisconnected(DisconnectCause cause) { pending=null; status = "Disconnected: " + cause; }
    public override void OnJoinRoomFailed(short code, string message) { status = "Join failed: " + code; }
    public override void OnCreateRoomFailed(short code, string message) { status = "Create failed: " + code; }
    private void RefreshStatus() { status = "Room occupants: " + PhotonNetwork.CurrentRoom.PlayerCount + "/2"; }
    public string Status { get { return status; } }

    private void OnGUI()
    {
        GUILayout.BeginArea(new Rect(12, 12, Mathf.Max(100, Mathf.Min(Screen.width-24, 520)), Mathf.Max(100, Screen.height-24)), GUI.skin.box);
        GUILayout.Label("Independent Unity WebGL room test");
        GUILayout.Label("Use only your own Photon application. No game servers.");
        GUI.enabled = !PhotonNetwork.IsConnected;
        GUILayout.Label("Test application ID");
        ownRealtimeAppId = GUILayout.PasswordField(ownRealtimeAppId, '*', 36);
        if (GUILayout.Button("Connect", GUILayout.Height(40))) Connect();
        GUI.enabled = PhotonNetwork.IsConnectedAndReady && !PhotonNetwork.InRoom;
        GUILayout.Label("Shared 12-character room code");
        roomCode = GUILayout.TextField(roomCode, 12);
        if (GUILayout.Button("Generate room code")) roomCode = Guid.NewGuid().ToString("N").Substring(0,12).ToUpperInvariant();
        if (GUILayout.Button("Join or create private room", GUILayout.Height(40))) { SetRoomCode(roomCode); JoinPrivateRoom(); }
        GUI.enabled = PhotonNetwork.InRoom && PhotonNetwork.CurrentRoom.PlayerCount == 2 && pending == null;
        if (GUILayout.Button("Send test / verify acknowledgment", GUILayout.Height(40))) SendProbe();
        GUI.enabled = PhotonNetwork.InRoom;
        if (GUILayout.Button("Leave room")) LeaveRoom();
        GUI.enabled = PhotonNetwork.IsConnected;
        if (GUILayout.Button("Disconnect")) PhotonNetwork.Disconnect();
        GUI.enabled = true;
        GUILayout.Label(status);
        GUILayout.Label("Peer messages received: " + received + " | Acknowledgments: " + acknowledgments);
        GUILayout.Label("Both players must send once and see PASS. This does not test game synchronization.");
        GUILayout.EndArea();
    }
}
