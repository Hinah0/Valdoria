class_name RTSCamera
extends Node3D

# Caméra RTS 3D libre façon Broken Arrow / Mechabellum :
# - ZQSD / WASD / Flèches : déplacement fluide orienté selon la vue
# - Molette : zoom tactique (proche) <-> vue stratégique globale
# - Clic droit glissé : rotation 360° + inclinaison verticale naturelle
# - Touche C : réinitialiser l'angle

var target_pos := Vector3(58.0, 0.0, 56.0)
var view_zone := "front" # "front" | "domaine"
var saved_front_pos := Vector3(58.0, 0.0, 56.0)
var yaw := 0.0
var pitch := -0.78 # radians (~ -45°)
var distance := 46.0

var min_dist := 14.0
var max_dist := 105.0
var min_pitch := -1.25
var max_pitch := -0.34

var camera: Camera3D

func _ready() -> void:
	camera = Camera3D.new()
	camera.fov = 48.0
	camera.near = 0.5
	camera.far = 360.0
	add_child(camera)
	_apply_transform(1.0)

func set_zone(zone: String) -> void:
	if view_zone == zone:
		return
	if view_zone == "front":
		saved_front_pos = target_pos
	view_zone = zone
	if zone == "domaine":
		target_pos = BattleWorld3D.DOMAINE_CENTER
		distance = 36.0
		pitch = -0.82
		yaw = 0.0
	else:
		target_pos = saved_front_pos

func reset_view() -> void:
	yaw = 0.0
	pitch = -0.78
	distance = 38.0
	if view_zone == "domaine":
		target_pos = BattleWorld3D.DOMAINE_CENTER

func rotate_by_drag(rel: Vector2) -> void:
	yaw -= rel.x * 0.0065
	pitch = clampf(pitch - rel.y * 0.0045, min_pitch, max_pitch)

func zoom_by(delta_steps: float) -> void:
	distance = clampf(distance * pow(0.88, delta_steps), min_dist, max_dist)

func _process(delta: float) -> void:
	var move := Vector2.ZERO
	if Input.is_key_pressed(KEY_W) or Input.is_key_pressed(KEY_Z) or Input.is_key_pressed(KEY_UP):
		move.y -= 1.0
	if Input.is_key_pressed(KEY_S) or Input.is_key_pressed(KEY_DOWN):
		move.y += 1.0
	if Input.is_key_pressed(KEY_A) or Input.is_key_pressed(KEY_Q) or Input.is_key_pressed(KEY_LEFT):
		move.x -= 1.0
	if Input.is_key_pressed(KEY_D) or Input.is_key_pressed(KEY_RIGHT):
		move.x += 1.0

	if move.length_squared() > 0.0:
		move = move.normalized()
		var speed := distance * 0.85
		var forward := Vector3(-sin(yaw), 0.0, -cos(yaw))
		var right := Vector3(cos(yaw), 0.0, -sin(yaw))
		target_pos += (right * move.x - forward * move.y) * speed * delta
		if view_zone == "domaine":
			target_pos.x = clampf(target_pos.x, BattleWorld3D.DOMAINE_MIN_X + 4.0, BattleWorld3D.DOMAINE_MAX_X - 4.0)
			target_pos.z = clampf(target_pos.z, BattleWorld3D.DOMAINE_MIN_Z + 4.0, BattleWorld3D.DOMAINE_MAX_Z - 4.0)
		else:
			target_pos.x = clampf(target_pos.x, 4.0, BattleWorld3D.MAP_W - 4.0)
			target_pos.z = clampf(target_pos.z, 4.0, BattleWorld3D.MAP_H - 4.0)

	_apply_transform(clampf(delta * 14.0, 0.0, 1.0))

func _apply_transform(weight: float) -> void:
	var offset := Vector3(
		sin(yaw) * cos(pitch) * distance,
		-sin(pitch) * distance,
		cos(yaw) * cos(pitch) * distance
	)
	var desired := target_pos + offset
	camera.global_position = camera.global_position.lerp(desired, weight) if weight < 1.0 else desired
	camera.look_at(target_pos, Vector3.UP)

func screen_to_ground(screen_pos: Vector2, world: BattleWorld3D) -> Vector3:
	var origin := camera.project_ray_origin(screen_pos)
	var dir := camera.project_ray_normal(screen_pos)
	if absf(dir.y) < 0.001:
		return target_pos
	# Marche le long du rayon pour trouver l'intersection exacte avec le relief 3D
	var t_flat := -origin.y / dir.y
	if t_flat < 0.0:
		return target_pos
	var hit := origin + dir * t_flat
	for _i in range(3):
		var h := world.get_height_at(hit.x, hit.z)
		var t := (h - origin.y) / dir.y
		hit = origin + dir * t
	if view_zone == "domaine":
		hit.x = clampf(hit.x, BattleWorld3D.DOMAINE_MIN_X + 2.0, BattleWorld3D.DOMAINE_MAX_X - 2.0)
		hit.z = clampf(hit.z, BattleWorld3D.DOMAINE_MIN_Z + 2.0, BattleWorld3D.DOMAINE_MAX_Z - 2.0)
		hit.y = 0.0
	else:
		hit.x = clampf(hit.x, 2.0, BattleWorld3D.MAP_W - 2.0)
		hit.z = clampf(hit.z, 2.0, BattleWorld3D.MAP_H - 2.0)
		hit.y = world.get_height_at(hit.x, hit.z)
	return hit
