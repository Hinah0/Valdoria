class_name BattleWorld3D
extends Node3D

# Carte 3D complète de Valdoria (120m x 76m) :
# - Relief 3D sculpté (6 collines avec rampes douces + rivière sinueuse)
# - 3 ponts en pierre 3D voûtés
# - Forêts 3D traversables qui bloquent la vision, donnent la furtivité et peuvent être brûlées !
# - Tours de guet 3D destructibles avec torches lumineuses
# - 6 Points Stratégiques 3D capturables
# - Ambiances aléatoires : Normal, Neige (particules 3D), Nuit (vraies lumières chaudes, 0 malus vision)

const MAP_W := 180.0
const MAP_H := 112.0
const GRID_X := 128
const GRID_Z := 80

# Arrière-plan 3D du Domaine (Intendance) + Portails jumeaux Domaine <-> Front
const DOMAINE_MIN_X := -68.0
const DOMAINE_MAX_X := -20.0
const DOMAINE_MIN_Z := 34.0
const DOMAINE_MAX_Z := 78.0
const DOMAINE_CENTER := Vector3(-44.0, 0.0, 56.0)
const DOMAINE_PORTAL_POS := Vector3(-25.0, 0.0, 56.0)
const FRONT_PORTAL_POS := Vector3(22.0, 0.0, 56.0)
const GOLD_VEINS := [
	Vector3(-58.0, 0.0, 42.0),
	Vector3(-58.0, 0.0, 70.0),
	Vector3(-44.0, 0.0, 40.0),
	Vector3(-44.0, 0.0, 72.0),
]

var ambiance := "clear" # "clear" | "night" (neige retirée pour le moment)
var trees: Array[Dictionary] = [] # {node, pos, burned}
var towers: Array[Dictionary] = [] # {id, node, pos, team, hp, max_hp, destroyed, hp_bar}
var capture_points: Array[Dictionary] = [] # {id, name, pos, owner, progress, ring_mat, flag_mat}

var sun_light: DirectionalLight3D
var world_env: WorldEnvironment
var terrain_mesh: MeshInstance3D
var water_mesh: MeshInstance3D
var snow_particles: GPUParticles3D
var props_root: Node3D

# 8 collines stratégiques sur les 3 couloirs (Nord montagneux, Centre, Sud)
const HILLS := [
	{"cx": 48.0, "cz": 18.0, "rx": 14.0, "rz": 10.0, "h": 3.8},
	{"cx": 46.0, "cz": 92.0, "rx": 13.0, "rz": 10.0, "h": 3.4},
	{"cx": 64.0, "cz": 54.0, "rx": 11.0, "rz": 9.0, "h": 2.8},
	{"cx": 114.0, "cz": 54.0, "rx": 14.0, "rz": 11.0, "h": 4.0},
	{"cx": 124.0, "cz": 18.0, "rx": 14.0, "rz": 10.0, "h": 3.6},
	{"cx": 126.0, "cz": 92.0, "rx": 13.0, "rz": 10.0, "h": 3.2},
	{"cx": 88.0, "cz": 8.0, "rx": 11.0, "rz": 7.0, "h": 3.2},
	{"cx": 146.0, "cz": 56.0, "rx": 12.0, "rz": 10.0, "h": 3.0},
]

const BRIDGE_ZS := [24.0, 56.0, 88.0]

func _ready() -> void:
	props_root = Node3D.new()
	add_child(props_root)
	_setup_lighting_and_env()
	_build_terrain()
	_build_water()
	_build_bridges()
	_build_capture_points()
	_build_towers()
	_build_forests()
	_build_domaine_and_portals()
	_setup_snow_particles()
	apply_ambiance("clear")

func is_in_domaine(pos: Vector3) -> bool:
	return pos.x >= DOMAINE_MIN_X + 2.0 and pos.x <= DOMAINE_MAX_X - 2.0 and pos.z >= DOMAINE_MIN_Z + 2.0 and pos.z <= DOMAINE_MAX_Z - 2.0

func is_on_gold_vein(pos: Vector3) -> bool:
	for v in GOLD_VEINS:
		if Vector2(pos.x - v.x, pos.z - v.z).length() <= 4.5:
			return true
	return false

var _gltf_cache: Dictionary = {}

func _spawn_gltf(path: String, sc: float = 1.0, rot_y_deg: float = 0.0) -> Node3D:
	if not ResourceLoader.exists(path):
		return null
	var packed: PackedScene = _gltf_cache.get(path, null)
	if packed == null:
		packed = load(path) as PackedScene
		if packed:
			_gltf_cache[path] = packed
	if packed == null:
		return null
	var inst := packed.instantiate() as Node3D
	if inst:
		inst.scale = Vector3.ONE * sc
		inst.rotation_degrees.y = rot_y_deg
	return inst

func _build_domaine_and_portals() -> void:
	# Plateau 3D verdoyant du Domaine (arrière-plan Intendance)
	var base := MeshInstance3D.new()
	var bmesh := BoxMesh.new()
	bmesh.size = Vector3(DOMAINE_MAX_X - DOMAINE_MIN_X, 2.2, DOMAINE_MAX_Z - DOMAINE_MIN_Z)
	base.mesh = bmesh
	base.position = Vector3(DOMAINE_CENTER.x, -1.1, DOMAINE_CENTER.z)
	var gmat := StandardMaterial3D.new()
	if ResourceLoader.exists("res://assets/ui/grass_seamless.png"):
		var gtex := load("res://assets/ui/grass_seamless.png") as Texture2D
		if gtex:
			gmat.albedo_texture = gtex
			gmat.uv1_scale = Vector3(10.0, 10.0, 1.0)
			gmat.albedo_color = Color(0.62, 0.78, 0.56)
		else:
			gmat.albedo_color = Color(0.27, 0.52, 0.21)
	else:
		gmat.albedo_color = Color(0.27, 0.52, 0.21)
	gmat.roughness = 0.9
	base.material_override = gmat
	props_root.add_child(base)

	# Route pavée centrale menant au Portail du Domaine
	var road := MeshInstance3D.new()
	var rmesh := BoxMesh.new()
	rmesh.size = Vector3(38.0, 0.14, 5.2)
	road.mesh = rmesh
	road.position = Vector3(-44.0, 0.02, 56.0)
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.56, 0.52, 0.44)
	road.material_override = rmat
	props_root.add_child(road)

	# 4 Filons d'Or brillants (+50 % Or/s si une Mine est posée dessus)
	var gold_mat := StandardMaterial3D.new()
	gold_mat.albedo_color = Color(1.0, 0.84, 0.20)
	gold_mat.emission_enabled = true
	gold_mat.emission = Color(0.95, 0.72, 0.12)
	gold_mat.emission_energy_multiplier = 1.4
	gold_mat.metallic = 0.75
	gold_mat.roughness = 0.25
	for v in GOLD_VEINS:
		var chest := _spawn_gltf("res://assets/models/dungeon/chest_gold.gltf", 1.15, 25.0)
		if chest:
			chest.position = v + Vector3(0.0, 0.0, 0.0)
			props_root.add_child(chest)
		var coins := _spawn_gltf("res://assets/models/dungeon/coin_stack_large.gltf", 1.25, -18.0)
		if coins:
			coins.position = v + Vector3(1.25, 0.0, 0.7)
			props_root.add_child(coins)
		for k in range(3):
			var crystal := MeshInstance3D.new()
			var cm := BoxMesh.new()
			cm.size = Vector3(0.95, 1.2 + k * 0.3, 0.95)
			crystal.mesh = cm
			crystal.position = v + Vector3((k - 1) * 1.1, 0.55, (k % 2) * 0.8 - 0.55)
			crystal.rotation_degrees = Vector3(8 * k, 28 * k, -6 * k)
			crystal.material_override = gold_mat
			props_root.add_child(crystal)

	# Les 2 Portails Arcaniques 3D (Domaine <-> Front)
	_build_arcane_portal(DOMAINE_PORTAL_POS)
	_build_arcane_portal(FRONT_PORTAL_POS)
	_build_citadels_and_village()

func _build_citadels_and_village() -> void:
	# Citadelle Alliée & Village médiéval à l'Ouest du Front (180x112)
	var ally_castle := _spawn_gltf("res://assets/models/medieval/building_castle_blue.gltf", 4.8, 90.0)
	if ally_castle:
		ally_castle.position = Vector3(11.0, get_height_at(11.0, 56.0), 56.0)
		props_root.add_child(ally_castle)
	for hp in [[13.0, 44.0, 45.0], [13.5, 68.0, -35.0], [10.0, 76.0, 15.0]]:
		var home := _spawn_gltf("res://assets/models/medieval/building_home_A_blue.gltf", 2.9, float(hp[2]))
		if home:
			home.position = Vector3(float(hp[0]), get_height_at(float(hp[0]), float(hp[1])), float(hp[1]))
			props_root.add_child(home)
	var mill := _spawn_gltf("res://assets/models/medieval/building_windmill_blue.gltf", 3.2, 20.0)
	if mill:
		mill.position = Vector3(12.0, get_height_at(12.0, 34.0), 34.0)
		props_root.add_child(mill)

	# Forteresse Sombre Ennemie à l'Est du Front
	var enemy_castle := _spawn_gltf("res://assets/models/medieval/building_castle_red.gltf", 5.2, -90.0)
	if enemy_castle:
		enemy_castle.position = Vector3(168.0, get_height_at(168.0, 56.0), 56.0)
		props_root.add_child(enemy_castle)
	for bz in [48.0, 64.0]:
		var ban := _spawn_gltf("res://assets/models/dungeon/banner_red.gltf", 2.0, -90.0)
		if ban:
			ban.position = Vector3(162.0, get_height_at(162.0, bz), bz)
			props_root.add_child(ban)

func _build_arcane_portal(pos: Vector3) -> void:
	var root := Node3D.new()
	root.position = Vector3(pos.x, get_height_at(pos.x, pos.z) if pos.x > 0.0 else 0.0, pos.z)
	props_root.add_child(root)

	var arch_gltf := _spawn_gltf("res://assets/models/dungeon/wall_arched.gltf", 1.55, 90.0)
	if arch_gltf:
		root.add_child(arch_gltf)
		for side in [-2.3, 2.3]:
			var pil := _spawn_gltf("res://assets/models/dungeon/pillar_decorated.gltf", 1.25, 0.0)
			if pil:
				pil.position = Vector3(0.0, 0.0, side)
				root.add_child(pil)
			var tch := _spawn_gltf("res://assets/models/dungeon/torch_lit.gltf", 1.2, 0.0)
			if tch:
				tch.position = Vector3(0.85, 2.8, side)
				root.add_child(tch)
	else:
		var stone_mat := StandardMaterial3D.new()
		stone_mat.albedo_color = Color(0.36, 0.38, 0.46)
		for side in [-2.0, 2.0]:
			var pillar := MeshInstance3D.new()
			var pm := BoxMesh.new()
			pm.size = Vector3(1.1, 5.2, 1.1)
			pillar.mesh = pm
			pillar.position = Vector3(0, 2.6, side)
			pillar.material_override = stone_mat
			root.add_child(pillar)
		var arch := MeshInstance3D.new()
		var am := BoxMesh.new()
		am.size = Vector3(1.2, 0.9, 5.4)
		arch.mesh = am
		arch.position = Vector3(0, 5.4, 0)
		arch.material_override = stone_mat
		root.add_child(arch)

	var vortex := MeshInstance3D.new()
	var vm := TorusMesh.new()
	vm.inner_radius = 1.25
	vm.outer_radius = 1.75
	vortex.mesh = vm
	vortex.rotation_degrees = Vector3(0, 0, 90)
	vortex.position = Vector3(0, 2.7, 0)
	var vmat := StandardMaterial3D.new()
	vmat.albedo_color = Color(0.55, 0.25, 1.0, 0.85)
	vmat.emission_enabled = true
	vmat.emission = Color(0.45, 0.82, 1.0)
	vmat.emission_energy_multiplier = 2.6
	vmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	vortex.material_override = vmat
	root.add_child(vortex)

	var light := OmniLight3D.new()
	light.light_color = Color(0.55, 0.72, 1.0)
	light.light_energy = 3.2
	light.omni_range = 14.0
	light.position = Vector3(0, 3.0, 0)
	root.add_child(light)

func spawn_domain_building_mesh(type_id: String, pos: Vector3) -> Node3D:
	var root := Node3D.new()
	root.position = Vector3(pos.x, 0.0, pos.z)
	props_root.add_child(root)

	var model_map := {
		"mine": "res://assets/models/medieval/building_mine_blue.gltf",
		"barracks": "res://assets/models/medieval/building_barracks_blue.gltf",
		"pike_hall": "res://assets/models/medieval/building_barracks_blue.gltf",
		"archery": "res://assets/models/medieval/building_archeryrange_blue.gltf",
		"assassin_guild": "res://assets/models/medieval/building_home_A_blue.gltf",
		"sniper_lodge": "res://assets/models/medieval/building_archeryrange_blue.gltf",
		"stables": "res://assets/models/medieval/building_blacksmith_blue.gltf",
		"mage_tower": "res://assets/models/medieval/building_tower_B_blue.gltf",
		"golem_forge": "res://assets/models/medieval/building_blacksmith_blue.gltf",
		"archmage_sanctum": "res://assets/models/medieval/building_tower_B_blue.gltf",
		"siege_shop": "res://assets/models/medieval/building_tower_catapult_blue.gltf",
		"chapel": "res://assets/models/medieval/building_church_blue.gltf",
	}
	var mpath: String = model_map.get(type_id, "")
	if mpath != "":
		var b_gltf := _spawn_gltf(mpath, 3.2 if (type_id == "mage_tower" or type_id == "archmage_sanctum") else 2.85, 90.0)
		if b_gltf:
			root.add_child(b_gltf)
			return root

	var roof_colors := {
		"mine": Color(0.88, 0.68, 0.16),
		"barracks": Color(0.18, 0.42, 0.78),
		"archery": Color(0.18, 0.56, 0.28),
		"stables": Color(0.58, 0.34, 0.18),
		"mage_tower": Color(0.48, 0.20, 0.78),
		"siege_shop": Color(0.42, 0.22, 0.16),
		"chapel": Color(0.86, 0.88, 0.92),
	}
	var is_tower := type_id == "mage_tower"
	var wall_h := 4.8 if is_tower else 2.8

	var body := MeshInstance3D.new()
	var bmesh := BoxMesh.new()
	bmesh.size = Vector3(3.6, wall_h, 3.6) if not is_tower else Vector3(2.8, wall_h, 2.8)
	body.mesh = bmesh
	body.position.y = wall_h * 0.5
	var wmat := StandardMaterial3D.new()
	wmat.albedo_color = Color(0.76, 0.70, 0.58)
	body.material_override = wmat
	root.add_child(body)

	var roof := MeshInstance3D.new()
	var rmesh := CylinderMesh.new()
	rmesh.top_radius = 0.12
	rmesh.bottom_radius = 2.6 if not is_tower else 2.1
	rmesh.height = 2.6 if is_tower else 2.0
	rmesh.radial_segments = 4
	roof.mesh = rmesh
	roof.rotation_degrees.y = 45.0
	roof.position.y = wall_h + (1.3 if is_tower else 1.0)
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = roof_colors.get(type_id, Color(0.6, 0.3, 0.2))
	roof.material_override = rmat
	root.add_child(roof)
	return root

func get_river_x(z: float) -> float:
	return 90.0 + sin(z * 0.10) * 5.2

func is_bridge_at(x: float, z: float) -> bool:
	var rx := get_river_x(z)
	if abs(x - rx) > 4.2:
		return false
	for bz in BRIDGE_ZS:
		if abs(z - bz) <= 3.1:
			return true
	return false

func is_water_at(x: float, z: float) -> bool:
	if is_bridge_at(x, z):
		return false
	return abs(x - get_river_x(z)) < 3.0

func get_height_at(x: float, z: float) -> float:
	if x < 0.0:
		return 0.0
	if is_water_at(x, z):
		return -0.75
	if is_bridge_at(x, z):
		var rx := get_river_x(z)
		var t := clampf(1.0 - abs(x - rx) / 4.2, 0.0, 1.0)
		return 0.45 + t * 0.45
	var h := 0.0
	for hill in HILLS:
		var dx: float = (x - float(hill["cx"])) / float(hill["rx"])
		var dz: float = (z - float(hill["cz"])) / float(hill["rz"])
		var d2: float = dx * dx + dz * dz
		if d2 < 1.0:
			var smooth := pow(1.0 - d2, 1.6)
			h = maxf(h, float(hill["h"]) * smooth)
	return h

func get_elevation_level(x: float, z: float) -> int:
	var h := get_height_at(x, z)
	if h >= 2.2:
		return 2
	if h >= 0.9:
		return 1
	return 0

func is_in_forest(pos: Vector3) -> bool:
	for t in trees:
		if t["burned"]:
			continue
		var tp: Vector3 = t["pos"]
		var d2 := (tp.x - pos.x) * (tp.x - pos.x) + (tp.z - pos.z) * (tp.z - pos.z)
		if d2 <= 16.0:
			return true
	return false

func has_line_of_sight(from_pos: Vector3, to_pos: Vector3) -> bool:
	var dist := Vector2(to_pos.x - from_pos.x, to_pos.z - from_pos.z).length()
	if dist <= 6.5:
		return true
	var steps := int(clampf(dist / 2.2, 3, 24))
	var start_h := from_pos.y + 1.2
	var end_h := to_pos.y + 1.2
	for i in range(1, steps):
		var frac := float(i) / float(steps)
		var px := lerpf(from_pos.x, to_pos.x, frac)
		var pz := lerpf(from_pos.z, to_pos.z, frac)
		var ray_h := lerpf(start_h, end_h, frac)
		if get_height_at(px, pz) > ray_h + 0.45:
			return false
	return true

func burn_forest_at(pos: Vector3, radius: float = 6.5) -> int:
	var burned := 0
	var r2 := radius * radius
	for t in trees:
		if t["burned"]:
			continue
		var tp: Vector3 = t["pos"]
		var d2 := (tp.x - pos.x) * (tp.x - pos.x) + (tp.z - pos.z) * (tp.z - pos.z)
		if d2 <= r2:
			t["burned"] = true
			var node: Node3D = t["node"]
			if is_instance_valid(node):
				node.visible = false
			burned += 1
	return burned

func find_tower_at(pos: Vector3, max_dist: float = 4.5) -> Dictionary:
	for tw in towers:
		if tw["destroyed"]:
			continue
		if (tw["pos"] as Vector3).distance_to(pos) <= max_dist:
			return tw
	return {}

func damage_tower(tw: Dictionary, raw_dmg: float, is_siege_or_fire: bool = false) -> bool:
	if tw.is_empty() or tw["destroyed"]:
		return false
	var mult := 2.0 if is_siege_or_fire else 0.75
	tw["hp"] = maxf(0.0, float(tw["hp"]) - raw_dmg * mult)
	if tw["hp"] <= 0.0:
		tw["destroyed"] = true
		if is_instance_valid(tw["node"]):
			(tw["node"] as Node3D).scale = Vector3(1.15, 0.22, 1.15)
		return true
	return false

func reset_round_world(new_ambiance: String) -> void:
	for t in trees:
		t["burned"] = false
		if is_instance_valid(t["node"]):
			t["node"].visible = true
	for tw in towers:
		tw["hp"] = tw["max_hp"]
		tw["destroyed"] = false
		if is_instance_valid(tw["node"]):
			tw["node"].scale = Vector3.ONE
	apply_ambiance(new_ambiance)

func _setup_lighting_and_env() -> void:
	sun_light = DirectionalLight3D.new()
	sun_light.rotation_degrees = Vector3(-48, -32, 0)
	sun_light.shadow_enabled = true
	sun_light.shadow_bias = 0.04
	sun_light.directional_shadow_max_distance = 160.0
	add_child(sun_light)

	world_env = WorldEnvironment.new()
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky.sky_material = sky_mat
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.glow_enabled = true
	env.glow_intensity = 0.35
	env.glow_bloom = 0.15
	env.fog_enabled = true
	env.fog_density = 0.0045
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.65
	world_env.environment = env
	add_child(world_env)

func apply_ambiance(mode: String) -> void:
	ambiance = mode
	var env := world_env.environment
	var sky_mat := env.sky.sky_material as ProceduralSkyMaterial
	if mode == "snow":
		sun_light.light_color = Color(0.88, 0.94, 1.0)
		sun_light.light_energy = 1.25
		sky_mat.sky_top_color = Color(0.55, 0.68, 0.84)
		sky_mat.sky_horizon_color = Color(0.82, 0.88, 0.95)
		env.fog_light_color = Color(0.80, 0.87, 0.94)
		env.fog_density = 0.0065
		env.ambient_light_energy = 0.82
		if snow_particles:
			snow_particles.emitting = true
	elif mode == "night":
		# Nuit purement esthétique : éclairage lunaire bleu + torches chaudes (aucun malus de vision)
		sun_light.light_color = Color(0.42, 0.56, 0.95)
		sun_light.light_energy = 0.62
		sky_mat.sky_top_color = Color(0.03, 0.05, 0.14)
		sky_mat.sky_horizon_color = Color(0.08, 0.12, 0.24)
		env.fog_light_color = Color(0.07, 0.10, 0.20)
		env.fog_density = 0.0055
		env.ambient_light_energy = 0.48
		if snow_particles:
			snow_particles.emitting = false
	else:
		sun_light.light_color = Color(1.0, 0.94, 0.82)
		sun_light.light_energy = 1.45
		sky_mat.sky_top_color = Color(0.24, 0.52, 0.86)
		sky_mat.sky_horizon_color = Color(0.76, 0.85, 0.92)
		env.fog_light_color = Color(0.72, 0.82, 0.88)
		env.fog_density = 0.0042
		env.ambient_light_energy = 0.65
		if snow_particles:
			snow_particles.emitting = false
	_rebuild_terrain_colors()

func _build_terrain() -> void:
	terrain_mesh = MeshInstance3D.new()
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.92
	terrain_mesh.material_override = mat
	add_child(terrain_mesh)
	_rebuild_terrain_colors()

func _rebuild_terrain_colors() -> void:
	if not terrain_mesh:
		return
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var dx := MAP_W / float(GRID_X)
	var dz := MAP_H / float(GRID_Z)

	for gz in range(GRID_Z):
		for gx in range(GRID_X):
			var x0 := gx * dx
			var z0 := gz * dz
			var x1 := x0 + dx
			var z1 := z0 + dz
			var p00 := Vector3(x0, get_height_at(x0, z0), z0)
			var p10 := Vector3(x1, get_height_at(x1, z0), z0)
			var p01 := Vector3(x0, get_height_at(x0, z1), z1)
			var p11 := Vector3(x1, get_height_at(x1, z1), z1)

			var c00 := _terrain_color(p00)
			var c10 := _terrain_color(p10)
			var c01 := _terrain_color(p01)
			var c11 := _terrain_color(p11)

			st.set_color(c00); st.add_vertex(p00)
			st.set_color(c10); st.add_vertex(p10)
			st.set_color(c11); st.add_vertex(p11)

			st.set_color(c00); st.add_vertex(p00)
			st.set_color(c11); st.add_vertex(p11)
			st.set_color(c01); st.add_vertex(p01)

	st.generate_normals()
	terrain_mesh.mesh = st.commit()

func _terrain_color(p: Vector3) -> Color:
	var is_snow := ambiance == "snow"
	if p.y < -0.25:
		return Color(0.18, 0.34, 0.45)
	# Routes vers les 3 ponts
	var on_road := false
	for bz in BRIDGE_ZS:
		if abs(p.z - bz) < 2.4 and p.x > 18.0 and p.x < 160.0 and p.y < 0.7:
			on_road = true
			break
	if on_road:
		return Color(0.72, 0.76, 0.80) if is_snow else Color(0.56, 0.48, 0.35)
	# Pentes rocheuses des collines
	var slope := absf(get_height_at(p.x + 1.0, p.z) - p.y) + absf(get_height_at(p.x, p.z + 1.0) - p.y)
	if slope > 0.38 and p.y > 0.25:
		return Color(0.58, 0.62, 0.68) if is_snow else Color(0.46, 0.36, 0.27)
	# Terres sombres ennemies à l'Est
	if p.x > 136.0:
		return Color(0.58, 0.62, 0.66) if is_snow else Color(0.28, 0.25, 0.24)
	# Village pavé à l'Ouest
	if p.x < 28.0 and p.z > 36.0 and p.z < 76.0:
		return Color(0.75, 0.79, 0.84) if is_snow else Color(0.52, 0.54, 0.58)
	# Prairie / Colline
	var noise := sin(p.x * 0.45) * cos(p.z * 0.45) * 0.04
	if is_snow:
		return Color(0.86 + noise, 0.90 + noise, 0.95 + noise)
	if p.y > 2.0:
		return Color(0.36 + noise, 0.62 + noise, 0.24 + noise)
	if p.y > 0.7:
		return Color(0.30 + noise, 0.56 + noise, 0.21 + noise)
	return Color(0.25 + noise, 0.49 + noise, 0.19 + noise)

func _build_water() -> void:
	water_mesh = MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(MAP_W, MAP_H)
	water_mesh.mesh = plane
	water_mesh.position = Vector3(MAP_W * 0.5, -0.30, MAP_H * 0.5)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.14, 0.46, 0.74, 0.84)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.roughness = 0.18
	mat.metallic = 0.15
	water_mesh.material_override = mat
	add_child(water_mesh)

func _build_bridges() -> void:
	var stone_mat := StandardMaterial3D.new()
	stone_mat.albedo_color = Color(0.58, 0.54, 0.48)
	stone_mat.roughness = 0.85

	var trim_mat := StandardMaterial3D.new()
	trim_mat.albedo_color = Color(0.44, 0.39, 0.34)
	trim_mat.roughness = 0.9

	for bz in BRIDGE_ZS:
		var rx := get_river_x(bz)
		var deck := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(9.0, 0.7, 5.8)
		deck.mesh = box
		deck.material_override = stone_mat
		deck.position = Vector3(rx, 0.35, bz)
		props_root.add_child(deck)

		for side in [-2.65, 2.65]:
			var wall := MeshInstance3D.new()
			var wbox := BoxMesh.new()
			wbox.size = Vector3(9.2, 0.75, 0.45)
			wall.mesh = wbox
			wall.material_override = trim_mat
			wall.position = Vector3(rx, 0.95, bz + side)
			props_root.add_child(wall)

func _build_capture_points() -> void:
	# 9 Points Stratégiques sur les 3 couloirs (Nord, Centre, Sud)
	var defs := [
		{"id": "cp_nw", "name": "Passe Nord-Ouest", "pos": Vector3(48.0, 0, 18.0)},
		{"id": "cp_wc", "name": "Carrefour Ouest", "pos": Vector3(64.0, 0, 54.0)},
		{"id": "cp_sw", "name": "Crête Sud-Ouest", "pos": Vector3(46.0, 0, 92.0)},
		{"id": "cp_mn", "name": "Pont du Nord", "pos": Vector3(84.0, 0, 24.0)},
		{"id": "cp_mid", "name": "Pont Central", "pos": Vector3(84.0, 0, 56.0)},
		{"id": "cp_ms", "name": "Pont du Sud", "pos": Vector3(84.0, 0, 88.0)},
		{"id": "cp_ne", "name": "Bastion Nord-Est", "pos": Vector3(124.0, 0, 18.0)},
		{"id": "cp_east", "name": "Colline Centrale", "pos": Vector3(114.0, 0, 54.0)},
		{"id": "cp_se", "name": "Autel Sud-Est", "pos": Vector3(126.0, 0, 92.0)},
	]
	for d in defs:
		var p: Vector3 = d["pos"]
		p.y = get_height_at(p.x, p.z)
		var root := Node3D.new()
		root.position = p
		props_root.add_child(root)

		var ring := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = 4.6
		torus.outer_radius = 5.0
		ring.mesh = torus
		ring.position.y = 0.12
		var rmat := StandardMaterial3D.new()
		rmat.albedo_color = Color(0.85, 0.85, 0.9, 0.75)
		rmat.emission_enabled = true
		rmat.emission = Color(0.75, 0.78, 0.85)
		rmat.emission_energy_multiplier = 0.6
		rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		ring.material_override = rmat
		root.add_child(ring)

		var pole := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.12
		cyl.bottom_radius = 0.16
		cyl.height = 4.5
		pole.mesh = cyl
		pole.position.y = 2.25
		root.add_child(pole)

		var flag := MeshInstance3D.new()
		var fbox := BoxMesh.new()
		fbox.size = Vector3(1.8, 1.0, 0.12)
		flag.mesh = fbox
		flag.position = Vector3(0.9, 3.9, 0)
		var fmat := StandardMaterial3D.new()
		fmat.albedo_color = Color(0.85, 0.85, 0.88)
		flag.material_override = fmat
		root.add_child(flag)

		capture_points.append({
			"id": d["id"], "name": d["name"], "pos": p,
			"owner": "neutral", "progress": 0.0,
			"ring_mat": rmat, "flag_mat": fmat,
		})

func _build_towers() -> void:
	var specs := [
		{"id": "tw_ally_1", "pos": Vector3(24.0, 0, 36.0), "team": "ally", "hp": 750.0},
		{"id": "tw_ally_2", "pos": Vector3(24.0, 0, 76.0), "team": "ally", "hp": 750.0},
		{"id": "tw_ally_3", "pos": Vector3(68.0, 0, 32.0), "team": "ally", "hp": 800.0},
		{"id": "tw_ally_4", "pos": Vector3(68.0, 0, 78.0), "team": "ally", "hp": 800.0},
		{"id": "tw_enemy_1", "pos": Vector3(148.0, 0, 24.0), "team": "enemy", "hp": 1000.0},
		{"id": "tw_enemy_2", "pos": Vector3(154.0, 0, 56.0), "team": "enemy", "hp": 1250.0},
		{"id": "tw_enemy_3", "pos": Vector3(148.0, 0, 88.0), "team": "enemy", "hp": 1000.0},
		{"id": "tw_enemy_4", "pos": Vector3(114.0, 0, 74.0), "team": "enemy", "hp": 950.0},
	]
	var stone_mat := StandardMaterial3D.new()
	stone_mat.albedo_color = Color(0.45, 0.46, 0.50)
	stone_mat.roughness = 0.88

	for s in specs:
		var p: Vector3 = s["pos"]
		p.y = get_height_at(p.x, p.z)
		var root := Node3D.new()
		root.position = p
		props_root.add_child(root)

		var tw_path := "res://assets/models/medieval/building_tower_A_blue.gltf" if s["team"] == "ally" else "res://assets/models/medieval/building_tower_A_red.gltf"
		var tw_gltf := _spawn_gltf(tw_path, 3.6, 90.0 if s["team"] == "ally" else -90.0)
		if tw_gltf:
			root.add_child(tw_gltf)
			var tch := _spawn_gltf("res://assets/models/dungeon/torch_lit.gltf", 1.15, 0.0)
			if tch:
				tch.position = Vector3(0.0, 3.8, 2.0)
				root.add_child(tch)
		else:
			var body := MeshInstance3D.new()
			var box := BoxMesh.new()
			box.size = Vector3(3.8, 6.2, 3.8)
			body.mesh = box
			body.position.y = 3.1
			body.material_override = stone_mat
			root.add_child(body)

			var roof := MeshInstance3D.new()
			var cone := CylinderMesh.new()
			cone.top_radius = 0.1
			cone.bottom_radius = 2.9
			cone.height = 3.4
			cone.radial_segments = 4
			roof.mesh = cone
			roof.rotation_degrees.y = 45.0
			roof.position.y = 7.9
			var rmat := StandardMaterial3D.new()
			rmat.albedo_color = Color(0.18, 0.36, 0.68) if s["team"] == "ally" else Color(0.62, 0.14, 0.16)
			roof.material_override = rmat
			root.add_child(roof)

		# Torche chaude (superbe en ambiance Nuit !)
		var torch := OmniLight3D.new()
		torch.light_color = Color(1.0, 0.64, 0.25)
		torch.light_energy = 1.8
		torch.omni_range = 12.0
		torch.position = Vector3(0, 4.5, 2.3)
		root.add_child(torch)

		towers.append({
			"id": s["id"], "node": root, "pos": p, "team": s["team"],
			"hp": s["hp"], "max_hp": s["hp"], "destroyed": false,
		})

func _build_forests() -> void:
	var groves := [
		Rect2(34, 30, 14, 14),
		Rect2(54, 68, 16, 14),
		Rect2(66, 12, 12, 11),
		Rect2(72, 92, 14, 12),
		Rect2(102, 26, 14, 12),
		Rect2(100, 70, 14, 14),
		Rect2(130, 34, 13, 13),
		Rect2(132, 68, 14, 13),
		Rect2(30, 82, 12, 12),
		Rect2(142, 10, 12, 10),
		Rect2(142, 92, 12, 12),
	]
	var trunk_mat := StandardMaterial3D.new()
	trunk_mat.albedo_color = Color(0.36, 0.22, 0.13)
	var leaf_mat := StandardMaterial3D.new()
	leaf_mat.albedo_color = Color(0.16, 0.42, 0.16)
	leaf_mat.roughness = 0.85

	var rng := RandomNumberGenerator.new()
	rng.seed = 4242
	for g in groves:
		for i in range(14):
			var tx := rng.randf_range(g.position.x, g.position.x + g.size.x)
			var tz := rng.randf_range(g.position.y, g.position.y + g.size.y)
			if is_water_at(tx, tz) or get_height_at(tx, tz) > 1.2:
				continue
			var ty := get_height_at(tx, tz)
			var tree := Node3D.new()
			tree.position = Vector3(tx, ty, tz)
			var sc := rng.randf_range(0.85, 1.35)
			props_root.add_child(tree)

			var tpath := "res://assets/models/medieval/trees_A_large.gltf" if (i % 2 == 0) else "res://assets/models/medieval/trees_B_large.gltf"
			var t_gltf := _spawn_gltf(tpath, 2.35 * sc, rng.randf_range(0.0, 360.0))
			if t_gltf:
				tree.add_child(t_gltf)
			else:
				tree.scale = Vector3.ONE * sc
				var trunk := MeshInstance3D.new()
				var tcyl := CylinderMesh.new()
				tcyl.top_radius = 0.18
				tcyl.bottom_radius = 0.28
				tcyl.height = 1.8
				trunk.mesh = tcyl
				trunk.position.y = 0.9
				trunk.material_override = trunk_mat
				tree.add_child(trunk)

				var crown := MeshInstance3D.new()
				var cmesh := CylinderMesh.new()
				cmesh.top_radius = 0.05
				cmesh.bottom_radius = 1.45
				cmesh.height = 3.2
				crown.mesh = cmesh
				crown.position.y = 3.1
				crown.material_override = leaf_mat
				tree.add_child(crown)

			trees.append({"node": tree, "pos": Vector3(tx, ty, tz), "burned": false})
		# Quelques rochers KayKit en lisière de forêt
		var rx := rng.randf_range(g.position.x, g.position.x + g.size.x)
		var rz := rng.randf_range(g.position.y, g.position.y + g.size.y)
		if not is_water_at(rx, rz):
			var rpath := "res://assets/models/medieval/rock_single_A.gltf" if (rng.randi() % 2 == 0) else "res://assets/models/medieval/rock_single_B.gltf"
			var r_gltf := _spawn_gltf(rpath, rng.randf_range(1.8, 2.6), rng.randf_range(0.0, 360.0))
			if r_gltf:
				r_gltf.position = Vector3(rx, get_height_at(rx, rz), rz)
				props_root.add_child(r_gltf)

func _setup_snow_particles() -> void:
	snow_particles = GPUParticles3D.new()
	snow_particles.amount = 650
	snow_particles.lifetime = 4.5
	snow_particles.emitting = false
	snow_particles.position = Vector3(MAP_W * 0.5, 26.0, MAP_H * 0.5)
	var pmat := ParticleProcessMaterial.new()
	pmat.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pmat.emission_box_extents = Vector3(MAP_W * 0.5, 1.0, MAP_H * 0.5)
	pmat.gravity = Vector3(-1.2, -5.5, 0.8)
	pmat.scale_min = 0.12
	pmat.scale_max = 0.24
	snow_particles.process_material = pmat
	var flake := SphereMesh.new()
	flake.radius = 0.5
	flake.height = 1.0
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.95, 0.98, 1.0)
	fmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	flake.material = fmat
	snow_particles.draw_pass_1 = flake
	add_child(snow_particles)
