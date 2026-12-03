class_name NetManager
extends Node

# Multijoueur natif Godot 4 basé sur ENetMultiplayerPeer (faible latence, zéro dépendance)
# Joueur 1 (Hôte) = Commandant & Simulation autoritaire
# Joueur 2 (Invité) = Intendant (constructions, pause/reprise, sorts, passifs, Draft)

signal status_changed(msg: String, is_online: bool, is_host: bool)

const DEFAULT_PORT := 7777
var is_online := false
var is_host := false
var peer: ENetMultiplayerPeer = null

func _ready() -> void:
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)

func host_game(port: int = DEFAULT_PORT) -> bool:
	disconnect_net()
	peer = ENetMultiplayerPeer.new()
	var err := peer.create_server(port, 2)
	if err != OK:
		status_changed.emit("Impossible d'ouvrir le port %d (code %d)" % [port, err], false, false)
		return false
	multiplayer.multiplayer_peer = peer
	is_online = true
	is_host = true
	var local_ip := _get_local_ipv4()
	status_changed.emit("Serveur ouvert sur %s:%d — En attente du Joueur 2..." % [local_ip, port], true, true)
	return true

func join_game(ip: String, port: int = DEFAULT_PORT) -> bool:
	disconnect_net()
	var clean_ip := ip.strip_edges()
	if clean_ip == "":
		clean_ip = "127.0.0.1"
	peer = ENetMultiplayerPeer.new()
	var err := peer.create_client(clean_ip, port)
	if err != OK:
		status_changed.emit("Erreur de connexion à %s:%d" % [clean_ip, port], false, false)
		return false
	multiplayer.multiplayer_peer = peer
	is_online = true
	is_host = false
	status_changed.emit("Connexion à %s:%d en cours..." % [clean_ip, port], true, false)
	return true

func disconnect_net() -> void:
	if peer:
		peer.close()
		peer = null
	multiplayer.multiplayer_peer = null
	is_online = false
	is_host = false
	status_changed.emit("Mode Solo", false, false)

func _on_peer_connected(id: int) -> void:
	if is_host:
		status_changed.emit("Joueur 2 connecté (ID %d) ! Partie Coop active." % id, true, true)

func _on_peer_disconnected(_id: int) -> void:
	status_changed.emit("L'autre joueur s'est déconnecté.", is_online, is_host)

func _on_connected_to_server() -> void:
	status_changed.emit("Connecté à l'hôte ! Vous jouez l'Intendant (J2).", true, false)

func _on_connection_failed() -> void:
	disconnect_net()
	status_changed.emit("Connexion échouée (vérifiez l'IP et le port 7777).", false, false)

func _on_server_disconnected() -> void:
	disconnect_net()
	status_changed.emit("Serveur déconnecté — retour en Solo.", false, false)

func _get_local_ipv4() -> String:
	for addr in IP.get_local_addresses():
		if addr.begins_with("192.168.") or addr.begins_with("10.") or addr.begins_with("172."):
			return addr
	return "127.0.0.1"
