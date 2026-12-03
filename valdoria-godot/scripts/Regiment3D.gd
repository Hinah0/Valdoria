class_name Regiment3D
extends Node3D

# Régiment 3D complet composé de vrais modèles 3D KayKit (.glb) :
# - Formation de soldats 3D qui épousent le relief des collines
# - Anneau de sélection doré + Cercle de portée d'attaque 3D au sol
# - File de waypoints (Shift + Clic droit : A -> B -> C)
# - Auto-attaque à portée, visée à distance (~1s), furtivité en forêt, bonus Rempart, soin qui ranime

static var _model_cache: Dictionary = {}

var reg_id: int = 0
var type_id: String = "infantry"
var team: String = "ally"
var def: Dictionary = {}
var stance: String = "defend" # "attack" | "defend" | "retreat"
var selected: bool = false
var alive: bool = true

var waypoints: Array[Vector3] = []
var target_reg: Regiment3D = null
var cohesion_bonus: bool = false
var is_stealthed: bool = false
var stealth_reveal_timer: float = 0.0
var rally_buff_timer: float = 0.0
var revive_pool: float = 0.0

var soldiers: Array[Dictionary] = [] # {node, hp, max_hp, alive, cd, windup, offset, phase, flash, upgrade_mesh}
var sel_ring: MeshInstance3D
var range_ring: MeshInstance3D
var aura_ring: MeshInstance3D
var torch_light: OmniLight3D

func setup(id: int, p_type_id: String, start_pos: Vector3, p_stance: String, world: BattleWorld3D, hp_scale: float = 1.0) -> void:
	reg_id = id
	type_id = p_type_id
	def = GameData.UNITS[type_id]
	team = def["team"]
	stance = p_stance
	position = Vector3(start_pos.x, world.get_height_at(start_pos.x, start_pos.z), start_pos.z)

	var count: int = def["count"]
	var cols := 3 if count <= 6 else 4
	var rows := int(ceil(float(count) / float(cols)))
	var gap := 1.45

	var scene := _get_model_scene(def["model"])
	for i in range(count):
		var c := i % cols
		var r := i / cols
		var off := Vector3((c - (cols - 1) * 0.5) * gap, 0.0, (r - (rows - 1) * 0.5) * gap)
		var snode := Node3D.new()
		snode.position = off
		add_child(snode)

		if scene:
			var inst: Node3D = scene.instantiate()
			inst.scale = Vector3.ONE * float(def.get("scale", 0.75))
			_tint_node(inst, def.get("tint", Color.WHITE))
			snode.add_child(inst)
		else:
			var cap := MeshInstance3D.new()
			var cm := CapsuleMesh.new()
			cm.radius = 0.35
			cm.height = 1.3
			cap.mesh = cm
			cap.position.y = 0.65
			var mat := StandardMaterial3D.new()
			mat.albedo_color = def.get("tint", Color(0.3, 0.55, 0.95))
			cap.material_override = mat
			snode.add_child(cap)

		# Halo doré d'amélioration (visible dès qu'un passif est débloqué sur cette unité !)
		var upg := MeshInstance3D.new()
		var crown := TorusMesh.new()
		crown.inner_radius = 0.25
		crown.outer_radius = 0.36
		upg.mesh = crown
		upg.position.y = 1.95 * float(def.get("scale", 0.75))
		var umat := StandardMaterial3D.new()
		umat.albedo_color = Color(1.0, 0.85, 0.2)
		umat.emission_enabled = true
		umat.emission = Color(1.0, 0.78, 0.15)
		umat.emission_energy_multiplier = 1.6
		upg.material_override = umat
		upg.visible = false
		snode.add_child(upg)

		var max_hp: float = float(def["hp"]) * hp_scale
		soldiers.append({
			"node": snode,
			"hp": max_hp,
			"max_hp": max_hp,
			"alive": true,
			"cd": randf_range(0.0, 0.35),
			"windup": 0.0,
			"offset": off,
			"phase": randf_range(0.0, TAU),
			"upgrade_mesh": upg,
		})

	# Anneau de sélection doré au sol
	sel_ring = _make_ring(2.3 if count > 1 else 1.4, 2.55 if count > 1 else 1.6, Color(0.98, 0.82, 0.25, 0.9))
	sel_ring.visible = false
	add_child(sel_ring)

	# Cercle de portée d'attaque clair au sol (visible quand sélectionné !)
	var base_r := float(def.get("range", 2.5))
	range_ring = _make_ring(maxf(2.0, base_r - 0.18), maxf(2.2, base_r), Color(0.35, 0.78, 1.0, 0.72))
	range_ring.visible = false
	add_child(range_ring)

	# Aura de soin verte permanente pour le Sanctuaire de Soin
	if def.get("is_healer", false):
		var hr := float(def.get("heal_radius", 11.5))
		aura_ring = _make_ring(hr - 0.22, hr, Color(0.28, 0.92, 0.48, 0.62))
		add_child(aura_ring)

	# Torche chaude subtile sur les régiments alliés (magnifique de nuit !)
	if team == "ally":
		torch_light = OmniLight3D.new()
		torch_light.light_color = Color(1.0, 0.72, 0.34)
		torch_light.light_energy = 0.0
		torch_light.omni_range = 9.5
		torch_light.position.y = 2.4
		add_child(torch_light)

static func _get_model_scene(path: String) -> PackedScene:
	if _model_cache.has(path):
		return _model_cache[path]
	var res := load(path)
	if res is PackedScene:
		_model_cache[path] = res
		return res
	return null

func _tint_node(node: Node, tint: Color) -> void:
	if tint == Color.WHITE:
		return
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		for si in range(mi.get_surface_override_material_count()):
			var mat := mi.get_active_material(si)
			if mat is StandardMaterial3D:
				var dup := mat.duplicate() as StandardMaterial3D
				dup.albedo_color = dup.albedo_color * tint
				mi.set_surface_override_material(si, dup)
	for child in node.get_children():
		_tint_node(child, tint)

func _make_ring(inner_r: float, outer_r: float, col: Color) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = inner_r
	torus.outer_radius = outer_r
	torus.rings = 32
	mi.mesh = torus
	mi.position.y = 0.14
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 0.9
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	return mi

func set_selected(v: bool) -> void:
	selected = v
	if sel_ring:
		sel_ring.visible = v
	if range_ring:
		range_ring.visible = v and float(def.get("range", 0.0)) > 0.5

func update_visual_upgrades(has_passive: bool, night_mode: bool, eff_range: float) -> void:
	for s in soldiers:
		var upg: MeshInstance3D = s["upgrade_mesh"]
		if is_instance_valid(upg):
			upg.visible = has_passive and s["alive"]
	if torch_light:
		torch_light.light_energy = 1.5 if night_mode else 0.0
	if range_ring and range_ring.visible and eff_range > 0.5:
		var base_r := maxf(2.0, float(def.get("range", 2.5)))
		var sc := eff_range / base_r
		range_ring.scale = Vector3(sc, 1.0, sc)

func get_stats() -> Dictionary:
	var total_hp := 0.0
	var max_hp := 0.0
	var alive_count := 0
	var max_windup := 0.0
	for s in soldiers:
		max_hp += s["max_hp"]
		if s["alive"]:
			total_hp += s["hp"]
			alive_count += 1
			max_windup = maxf(max_windup, s["windup"])
	return {
		"hp": total_hp,
		"max_hp": maxf(1.0, max_hp),
		"alive_count": alive_count,
		"max_count": soldiers.size(),
		"windup_ratio": max_windup / maxf(0.01, float(def.get("windup", 0.0))) if float(def.get("windup", 0.0)) > 0.0 else 0.0,
	}

func issue_move(dest: Vector3, world: BattleWorld3D, append: bool = false) -> void:
	if def.get("is_healer", false):
		return # Le Sanctuaire de Soin est 100 % statique !
	target_reg = null
	if not append:
		waypoints.clear()
	var origin := waypoints[-1] if waypoints.size() > 0 else position
	# Si le trajet traverse la rivière, on passe automatiquement par le pont le plus proche !
	var rx_orig := world.get_river_x(origin.z)
	var rx_dest := world.get_river_x(dest.z)
	if (origin.x < rx_orig - 2.0 and dest.x > rx_dest + 2.0) or (origin.x > rx_orig + 2.0 and dest.x < rx_dest - 2.0):
		var best_bz := BattleWorld3D.BRIDGE_ZS[0]
		var best_d := 9999.0
		for bz in BattleWorld3D.BRIDGE_ZS:
			var d := absf(origin.z - bz) + absf(dest.z - bz)
			if d < best_d:
				best_d = d
				best_bz = bz
		var brx := world.get_river_x(best_bz)
		var entry_x := brx - 4.5 if origin.x < brx else brx + 4.5
		var exit_x := brx + 4.5 if origin.x < brx else brx - 4.5
		waypoints.append(Vector3(entry_x, world.get_height_at(entry_x, best_bz), best_bz))
		waypoints.append(Vector3(exit_x, world.get_height_at(exit_x, best_bz), best_bz))
	waypoints.append(Vector3(dest.x, world.get_height_at(dest.x, dest.z), dest.z))

func apply_damage(raw_dmg: float, armor_bonus: float, is_monster_bonus: float = 1.0) -> void:
	var living: Array[Dictionary] = []
	for s in soldiers:
		if s["alive"]:
			living.append(s)
	if living.is_empty():
		alive = false
		return
	var target_s: Dictionary = living[randi() % living.size()]
	var stance_armor := 0.30 if stance == "defend" else 0.0
	var coh_armor := 0.15 if (cohesion_bonus and (type_id == "infantry" or type_id == "pikeman")) else 0.0
	var total_armor := clampf(float(def.get("armor", 0.1)) + stance_armor + armor_bonus + coh_armor, 0.0, 0.84)
	var dmg := maxf(1.0, raw_dmg * is_monster_bonus * (1.0 - total_armor))
	target_s["hp"] -= dmg
	if target_s["hp"] <= 0.0:
		target_s["hp"] = 0.0
		target_s["alive"] = false
		(target_s["node"] as Node3D).visible = false
	var any_alive := false
	for s in soldiers:
		if s["alive"]:
			any_alive = true
			break
	if not any_alive:
		alive = false
		visible = false

func heal_and_revive(heal_amount: float) -> bool:
	var healed := false
	var first_dead: Dictionary = {}
	for s in soldiers:
		if not s["alive"]:
			if first_dead.is_empty():
				first_dead = s
			continue
		if s["hp"] < s["max_hp"]:
			s["hp"] = minf(s["max_hp"], s["hp"] + heal_amount)
			healed = true
	# Ranime les soldats tombés dans les régiments à PV bas !
	if not first_dead.is_empty():
		revive_pool += heal_amount * 1.45
		healed = true
		var thresh: float = first_dead["max_hp"] * 0.45
		if revive_pool >= thresh:
			revive_pool -= thresh
			first_dead["alive"] = true
			first_dead["hp"] = maxf(10.0, thresh)
			(first_dead["node"] as Node3D).visible = true
	return healed
