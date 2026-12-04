class_name Regiment3D
extends Node3D

# Régiment 3D complet composé de vrais modèles 3D KayKit (.glb) :
# - Formation de soldats 3D qui épousent le relief des collines
# - Anneau de sélection doré + Cercle de portée d'attaque 3D au sol
# - File de waypoints (Shift + Clic droit : A -> B -> C)
# - Auto-attaque à portée, visée à distance (~1s), furtivité en forêt, bonus Rempart, soin qui ranime

static var _model_cache: Dictionary = {}
static var _anim_lib_loaded := false
static var _shared_anim_lib: AnimationLibrary = null

var reg_id: int = 0
var type_id: String = "infantry"
var team: String = "ally"
var def: Dictionary = {}
var stance: String = "defend" # "attack" | "defend" | "retreat"
var formation: String = "standard" # "standard" | "shieldwall" | "wedge" | "loose"
var facing: Vector3 = Vector3(1.0, 0.0, 0.0)
var hold_fire: bool = false
var ammo: float = 0.0
var max_ammo: float = 0.0
var ammo_label: String = ""
var xp: float = 0.0
var vet_level: int = 0 # 0..3 (★ / ★★ / ★★★)
var control_group: int = 0 # 0 = aucun, 1..4 = Ctrl+1..4
var selected: bool = false
var alive: bool = true

var waypoints: Array[Vector3] = []
var target_reg: Regiment3D = null
var cohesion_bonus: bool = false
var is_stealthed: bool = false
var stealth_reveal_timer: float = 0.0
var rally_buff_timer: float = 0.0
var frost_timer: float = 0.0
var revive_pool: float = 0.0
var morale: float = 100.0
var routed: bool = false
var garrison_tower_id: String = ""
var pending_garrison_tower_id: String = ""
var target_tower_id: String = ""
var boss_slam_cd: float = 6.5

var soldiers: Array[Dictionary] = [] # {node, hp, max_hp, alive, cd, windup, offset, phase, upgrade_mesh, anim_player, cur_anim}
var sel_ring: MeshInstance3D
var range_ring: MeshInstance3D
var aura_ring: MeshInstance3D
var torch_light: OmniLight3D

const WEAPON_BY_UNIT := {
	"infantry": ["res://assets/models/sword_1handed.gltf", "res://assets/models/shield_badge_color.gltf"],
	"knight": ["res://assets/models/sword_2handed_color.gltf", "res://assets/models/shield_square_color.gltf"],
	"archer": ["res://assets/models/bow_withString.gltf", ""],
	"pikeman": ["res://assets/models/axe_2handed.gltf", ""],
	"mage": ["res://assets/models/staff.gltf", "res://assets/models/spellbook_open.gltf"],
	"healer": ["res://assets/models/staff.gltf", ""],
	"witcher": ["res://assets/models/dagger.gltf", "res://assets/models/sword_1handed.gltf"],
	"trebuchet": ["res://assets/models/axe_2handed.gltf", ""],
	"supply_cart": ["res://assets/models/mug_full.gltf", ""],
	"assassin": ["res://assets/models/dagger.gltf", "res://assets/models/dagger.gltf"],
	"sniper": ["res://assets/models/bow_withString.gltf", ""],
	"mana_golem": ["res://assets/models/axe_2handed.gltf", "res://assets/models/shield_square_color.gltf"],
	"grand_archmage": ["res://assets/models/staff.gltf", "res://assets/models/spellbook_open.gltf"],
	"runic_knight": ["res://assets/models/sword_2handed_color.gltf", "res://assets/models/shield_square_color.gltf"],
	"fire_archer": ["res://assets/models/bow_withString.gltf", ""],
	"royal_guard": ["res://assets/models/sword_2handed_color.gltf", "res://assets/models/shield_badge_color.gltf"],
	"orc_infantry": ["res://assets/models/axe_1handed.gltf", "res://assets/models/shield_round_barbarian.gltf"],
	"orc_archer": ["res://assets/models/bow.gltf", ""],
	"demon": ["res://assets/models/axe_2handed.gltf", ""],
	"blood_monster": ["res://assets/models/axe_2handed.gltf", ""],
	"warlord_boss": ["res://assets/models/sword_2handed.gltf", "res://assets/models/shield_spikes.gltf"],
}

func setup(id: int, p_type_id: String, start_pos: Vector3, p_stance: String, world: BattleWorld3D, hp_scale: float = 1.0) -> void:
	reg_id = id
	type_id = p_type_id
	def = GameData.UNITS[type_id]
	team = def["team"]
	stance = p_stance
	facing = Vector3(1.0, 0.0, 0.0) if team == "ally" else Vector3(-1.0, 0.0, 0.0)
	# Initialisation Munitions / Mana (façon Broken Arrow) pour les unités à distance alliées
	if team == "ally" and bool(def.get("ranged", false)):
		if type_id == "trebuchet":
			max_ammo = 10.0; ammo_label = "Boulets"
		elif type_id == "mage" or type_id == "grand_archmage":
			max_ammo = 16.0; ammo_label = "Mana"
		elif type_id == "sniper":
			max_ammo = 18.0; ammo_label = "Carreaux"
		else:
			max_ammo = 24.0; ammo_label = "Flèches"
		ammo = max_ammo
	position = Vector3(start_pos.x, world.get_height_at(start_pos.x, start_pos.z), start_pos.z)

	var count: int = def["count"]
	var cols := 3 if count <= 6 else 4
	var rows := int(ceil(float(count) / float(cols)))
	var gap := 1.45

	var scene := _get_model_scene(def["model"])
	_ensure_shared_animations()
	var weap_pair: Array = WEAPON_BY_UNIT.get(type_id, ["", ""])
	for i in range(count):
		var c := i % cols
		var r := i / cols
		var off := Vector3((c - (cols - 1) * 0.5) * gap, 0.0, (r - (rows - 1) * 0.5) * gap)
		var snode := Node3D.new()
		snode.position = off
		add_child(snode)

		var anim_p: AnimationPlayer = null
		if scene:
			var inst: Node3D = scene.instantiate()
			inst.scale = Vector3.ONE * float(def.get("scale", 0.75))
			_tint_node(inst, def.get("tint", Color.WHITE))
			snode.add_child(inst)
			_attach_weapons(inst, weap_pair[0], weap_pair[1])
			anim_p = _setup_anim_player(inst)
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
			"anim_player": anim_p,
			"cur_anim": "",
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
	if path == "":
		return null
	if _model_cache.has(path):
		return _model_cache[path]
	var res := load(path)
	if res is PackedScene:
		_model_cache[path] = res
		return res
	return null

static func _ensure_shared_animations() -> void:
	if _anim_lib_loaded:
		return
	_anim_lib_loaded = true
	_shared_anim_lib = AnimationLibrary.new()
	for anim_path in ["res://assets/models/Rig_Medium_General.glb", "res://assets/models/Rig_Medium_MovementBasic.glb"]:
		var sc := _get_model_scene(anim_path)
		if sc == null:
			continue
		var tmp := sc.instantiate()
		var ap := _find_anim_player(tmp)
		if ap:
			for aname in ap.get_animation_list():
				if not _shared_anim_lib.has_animation(aname):
					var anim := ap.get_animation(aname).duplicate()
					var low := aname.to_lower()
					if low.contains("idle") or low.contains("walk") or low.contains("run"):
						anim.loop_mode = Animation.LOOP_LINEAR
					_shared_anim_lib.add_animation(aname, anim)
		tmp.free()

static func _find_anim_player(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n as AnimationPlayer
	for c in n.get_children():
		var found := _find_anim_player(c)
		if found:
			return found
	return null

static func _find_skeleton(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var found := _find_skeleton(c)
		if found:
			return found
	return null

func _setup_anim_player(inst: Node3D) -> AnimationPlayer:
	var ap := _find_anim_player(inst)
	if ap == null:
		ap = AnimationPlayer.new()
		inst.add_child(ap)
	if _shared_anim_lib and not ap.has_animation_library("kk"):
		ap.add_animation_library("kk", _shared_anim_lib)
	_play_best_anim(ap, "idle")
	return ap

func _play_best_anim(ap: AnimationPlayer, kind: String) -> void:
	if ap == null or not is_instance_valid(ap):
		return
	var list := ap.get_animation_list()
	var pick := ""
	for an in list:
		var low := an.to_lower()
		if kind == "walk" and (low.contains("walking_a") or low.contains("running_a") or low.contains("walk") or low.contains("run")):
			pick = an
			break
		elif kind == "attack" and (low.contains("interact") or low.contains("hit") or low.contains("attack") or low.contains("jump")):
			pick = an
			break
		elif kind == "idle" and low.contains("idle"):
			pick = an
			break
	if pick != "" and ap.current_animation != pick:
		ap.play(pick, 0.15)

func play_anim_state(state_name: String) -> void:
	for s in soldiers:
		if not s["alive"]:
			continue
		if s["cur_anim"] != state_name:
			s["cur_anim"] = state_name
			_play_best_anim(s["anim_player"], state_name)

func trigger_attack_lunge(s: Dictionary) -> void:
	var sn: Node3D = s["node"]
	if not is_instance_valid(sn):
		return
	_play_best_anim(s["anim_player"], "attack")
	var tw := create_tween()
	tw.tween_property(sn, "scale", Vector3(1.16, 0.94, 1.16), 0.10)
	tw.tween_property(sn, "scale", Vector3.ONE, 0.14)

func _attach_weapons(inst: Node3D, right_path: String, left_path: String) -> void:
	var skel := _find_skeleton(inst)
	if right_path != "":
		var rsc := _get_model_scene(right_path)
		if rsc:
			var wnode: Node3D = rsc.instantiate()
			if skel and skel.find_bone("handslot.r") >= 0:
				var ba := BoneAttachment3D.new()
				ba.bone_name = "handslot.r"
				skel.add_child(ba)
				ba.add_child(wnode)
			else:
				wnode.position = Vector3(-0.55, 0.95, 0.25)
				inst.add_child(wnode)
	if left_path != "":
		var lsc := _get_model_scene(left_path)
		if lsc:
			var lnode: Node3D = lsc.instantiate()
			if skel and skel.find_bone("handslot.l") >= 0:
				var ba := BoneAttachment3D.new()
				ba.bone_name = "handslot.l"
				skel.add_child(ba)
				ba.add_child(lnode)
			else:
				lnode.position = Vector3(0.55, 0.95, 0.25)
				inst.add_child(lnode)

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

func enter_garrison(tw: Dictionary) -> void:
	garrison_tower_id = tw["id"]
	pending_garrison_tower_id = ""
	waypoints.clear()
	target_tower_id = ""
	var tp: Vector3 = tw["pos"]
	position = Vector3(tp.x, tp.y + 5.6, tp.z)

func exit_garrison(world: BattleWorld3D) -> void:
	if garrison_tower_id == "":
		return
	garrison_tower_id = ""
	pending_garrison_tower_id = ""
	position.x += 3.8 if team == "ally" else -3.8
	position.y = world.get_height_at(position.x, position.z)

func issue_move(dest: Vector3, world: BattleWorld3D, append: bool = false) -> void:
	if def.get("is_healer", false):
		return # Le Sanctuaire de Soin est 100 % statique !
	if garrison_tower_id != "":
		exit_garrison(world)
	target_reg = null
	target_tower_id = ""
	pending_garrison_tower_id = ""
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

func set_formation(form: String) -> void:
	if not GameData.FORMATIONS.has(form):
		return
	formation = form
	var cnt := soldiers.size()
	if cnt <= 1:
		return
	for i in range(cnt):
		var off := Vector3.ZERO
		if form == "shieldwall":
			# Ligne serrée compacte
			var row := i / 3
			var col := i % 3
			off = Vector3((row - 0.5) * 0.95, 0.0, (col - 1.0) * 1.05)
		elif form == "wedge":
			# Triangle de charge en pointe
			var tier := 0 if i == 0 else (1 if i <= 2 else 2)
			var slot := 0.0 if i == 0 else ((i - 1.5) * 1.45 if i <= 2 else (i - 4.0) * 1.55)
			off = Vector3((1.0 - tier) * 1.35, 0.0, slot)
		elif form == "loose":
			# Éparpillée anti-dégâts de zone
			var cols := 3 if cnt >= 6 else 2
			var r := i / cols
			var c := i % cols
			off = Vector3((r - 0.5) * 2.45, 0.0, (c - (cols - 1) * 0.5) * 2.65)
		else:
			var cols := 3 if cnt >= 6 else 2
			var r := i / cols
			var c := i % cols
			off = Vector3((r - 0.5) * 1.45, 0.0, (c - (cols - 1) * 0.5) * 1.55)
		soldiers[i]["offset"] = off
		var sn: Node3D = soldiers[i]["node"]
		if is_instance_valid(sn):
			sn.position = off

func get_vet_stars() -> String:
	if vet_level >= 3: return "★★★"
	if vet_level == 2: return "★★"
	if vet_level == 1: return "★"
	return ""

func get_vet_dmg_mult() -> float:
	return 1.0 + vet_level * 0.12

func get_vet_cd_mult() -> float:
	return 1.0 - vet_level * 0.07

func add_xp(amount: float) -> bool:
	if team != "ally" or vet_level >= 3:
		return false
	xp += amount
	var new_lvl := 3 if xp >= 420.0 else (2 if xp >= 220.0 else (1 if xp >= 90.0 else 0))
	if new_lvl > vet_level:
		vet_level = new_lvl
		morale = minf(100.0, morale + 25.0)
		return true
	return false

func refill_ammo(amount: float) -> bool:
	if max_ammo <= 0.0 or ammo >= max_ammo:
		return false
	ammo = minf(max_ammo, ammo + amount)
	return true

func apply_damage(raw_dmg: float, armor_bonus: float, is_monster_bonus: float = 1.0, is_splash: bool = false, flank_mult: float = 1.0, extra_morale_hit: float = 0.0) -> void:
	var living: Array[Dictionary] = []
	for s in soldiers:
		if s["alive"]:
			living.append(s)
	if living.is_empty():
		alive = false
		return
	var target_s: Dictionary = living[randi() % living.size()]
	var fdef: Dictionary = GameData.FORMATIONS.get(formation, GameData.FORMATIONS["standard"])
	var stance_armor := 0.30 if stance == "defend" else 0.0
	var form_armor := float(fdef.get("armor", 0.0))
	var coh_armor := 0.15 if (cohesion_bonus and (type_id == "infantry" or type_id == "pikeman" or type_id == "royal_guard")) else 0.0
	var gar_armor := 0.45 if garrison_tower_id != "" else 0.0
	var vet_armor := vet_level * 0.05
	var total_armor := clampf(float(def.get("armor", 0.1)) + stance_armor + form_armor + armor_bonus + coh_armor + gar_armor + vet_armor, 0.0, 0.88)
	var eff_flank := 1.0 if bool(fdef.get("flank_immune", false)) else flank_mult
	var splash_mult := float(fdef.get("splash_taken", 1.0)) if is_splash else 1.0
	var dmg := maxf(1.0, raw_dmg * is_monster_bonus * eff_flank * splash_mult * (1.0 - total_armor))
	target_s["hp"] -= dmg
	var m_hit := 3.2 + (0.0 if bool(fdef.get("flank_immune", false)) else extra_morale_hit)
	morale = maxf(0.0, morale - m_hit)
	if target_s["hp"] <= 0.0:
		target_s["hp"] = 0.0
		target_s["alive"] = false
		(target_s["node"] as Node3D).visible = false
		morale = maxf(0.0, morale - 7.5)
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
