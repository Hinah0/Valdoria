extends Node3D

# Contrôleur principal de VALDORIA 3D (Godot 4)
# Regroupe : Monde 3D, Caméra RTS 360°, Régiments KayKit 3D, Combat, Soin qui ranime,
# Domaine Intendant (Pause/Lancer façon AoE), Draft Roguelike PvE Infini & HUD Médiéval.

var world: BattleWorld3D
var rts_cam: RTSCamera
var overlay_2d: Overlay2D
var sfx: Sound3D
var net: NetManager
var units_root: Node3D
var fx_root: Node3D
var spell_preview_ring: MeshInstance3D

var regiments: Array[Regiment3D] = []
var projectiles: Array[Dictionary] = []
var fire_zones: Array[Dictionary] = []
var telegraphs: Array[Dictionary] = [] # {node, pos, radius, dmg, timer}
var pings: Array[Dictionary] = [] # {pos, label, timer}
var domain_buildings: Array[Dictionary] = [] # {id, type_id, pos, node, progress, paused}
var domaine_marchers: Array[Dictionary] = [] # {node, type_id, pos}
var build_preview_mesh: MeshInstance3D
var pending_build_type := ""

var next_reg_id := 1
var next_bld_id := 1

# État de la partie
var selected_general_id := "knight_gen"
var round_scout_text := ""
var round_num := 1
var best_round := 1
var phase := "general_select" # "general_select" | "deployment" | "playing" | "draft" | "defeat"
var deploy_timer := 30.0
var paused := false
var game_speed := 0.72 # Rythme tactique ralenti par défaut (0.5x / 0.72x / 1.0x / 1.5x)
var btn_speed: Button
var active_role := "commander" # "commander" | "steward"

var gold := 180.0
var round_gold_earned := 0.0
var round_gold_cap := 350.0
var round_units_created := 0
var round_unit_cap := 4
var enemy_reserves: Array[String] = []
var enemy_spawn_timer := 12.0

var unlocked_passives: Dictionary = {}
var active_relics: Array[String] = []
var draft_choices: Array[String] = []
var draft_rerolled: Array[bool] = [false, false, false]
var draft_picked := -1
var support_cds := {"volley": 0.0, "dragon": 0.0, "horn": 0.0, "frost": 0.0}
var pending_support := ""
var net_sync_timer := 0.0
var lobby_overlay: ColorRect
var lbl_lobby_status: Label
var ip_input: LineEdit
var btn_sound_toggle: Button
var lbl_net_badge: Label

# Contrôles souris
var left_drag_start := Vector2.ZERO
var left_dragging := false
var right_drag_start := Vector2.ZERO
var right_dragging := false
var right_moved := false
var frontline_dragging := false
var frontline_world_start := Vector3.ZERO
var frontline_world_end := Vector3.ZERO
var inspected_enemy: Regiment3D = null

# Références UI
var lbl_round: Label
var lbl_gold: Label
var lbl_gold_rate: Label
var lbl_units: Label
var lbl_ambiance: Label
var deploy_bar: PanelContainer
var lbl_deploy: Label
var lbl_scout_intel: Label
var general_overlay: ColorRect
var lbl_banner: Label
var banner_timer := 0.0
var settings_menu: PanelContainer
var btn_cmd_tab: Button
var btn_stw_tab: Button

var dock_commander: PanelContainer
var portrait_panel: PanelContainer
var portrait_badge: Label
var portrait_hp_lbl: Label
var portrait_hp_bar: ProgressBar
var portrait_pivot: Node3D
var portrait_model_type := ""
var lbl_sel_name: Label
var lbl_sel_stats: Label
var passives_box: BoxContainer
var btn_exit_garrison: Button
var btn_stop_unit: Button
var btn_hold_fire: Button
var stance_btns: Dictionary = {}
var formation_btns: Dictionary = {}

var dock_steward: PanelContainer
var steward_bld_list: VBoxContainer
var steward_build_btns: HBoxContainer
var fusion_box: HBoxContainer
var btn_supply_cart: Button
var btn_domaine_toggle: Button
var btn_toggle_all_prod: Button
var support_btns: Dictionary = {}

var draft_overlay: ColorRect
var draft_cards_box: HBoxContainer
var btn_next_round: Button
var lbl_draft_title: Label

func _ready() -> void:
	units_root = Node3D.new()
	fx_root = Node3D.new()
	add_child(units_root)
	add_child(fx_root)

	world = BattleWorld3D.new()
	add_child(world)

	rts_cam = RTSCamera.new()
	add_child(rts_cam)

	sfx = Sound3D.new()
	add_child(sfx)

	net = NetManager.new()
	add_child(net)
	net.status_changed.connect(_on_net_status_changed)

	# Cercle 3D de prévisualisation de ciblage pour les sorts (suit la souris au sol !)
	spell_preview_ring = MeshInstance3D.new()
	var pt := TorusMesh.new()
	pt.inner_radius = 8.6
	pt.outer_radius = 9.2
	spell_preview_ring.mesh = pt
	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color(1.0, 0.72, 0.22, 0.85)
	pmat.emission_enabled = true
	pmat.emission = Color(1.0, 0.65, 0.15)
	pmat.emission_energy_multiplier = 2.0
	pmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	spell_preview_ring.material_override = pmat
	spell_preview_ring.visible = false
	add_child(spell_preview_ring)

	# Prévisualisation 3D de placement de bâtiment sur le Domaine
	build_preview_mesh = MeshInstance3D.new()
	var bpm := BoxMesh.new()
	bpm.size = Vector3(3.8, 3.0, 3.8)
	build_preview_mesh.mesh = bpm
	var bpmat := StandardMaterial3D.new()
	bpmat.albedo_color = Color(0.28, 0.92, 0.45, 0.55)
	bpmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	build_preview_mesh.material_override = bpmat
	build_preview_mesh.visible = false
	add_child(build_preview_mesh)

	_build_ui()
	_start_new_game()

func _start_new_game() -> void:
	for r in regiments:
		if is_instance_valid(r):
			r.queue_free()
	regiments.clear()
	for b in domain_buildings:
		if b.has("node") and is_instance_valid(b["node"]):
			b["node"].queue_free()
	domain_buildings.clear()
	for m in domaine_marchers:
		if is_instance_valid(m["node"]):
			m["node"].queue_free()
	domaine_marchers.clear()
	_clear_fx()
	unlocked_passives.clear()
	active_relics.clear()
	next_reg_id = 1
	next_bld_id = 1
	round_num = 1
	gold = 180.0
	round_gold_earned = 0.0
	round_gold_cap = 350.0
	pending_build_type = ""
	support_cds = {"volley": 0.0, "dragon": 0.0, "horn": 0.0, "frost": 0.0}
	# Mine d'Or initiale posée sur un Filon d'Or du Domaine !
	var init_mine_pos := BattleWorld3D.GOLD_VEINS[0]
	var init_mine_node := world.spawn_domain_building_mesh("mine", init_mine_pos)
	domain_buildings.append({"id": next_bld_id, "type_id": "mine", "pos": init_mine_pos, "node": init_mine_node, "progress": 0.0, "paused": false})
	next_bld_id += 1

	# Ouvre la sélection du Général (conditionne unités de départ, bâtiments & bonus)
	phase = "general_select"
	draft_overlay.visible = false
	if general_overlay:
		general_overlay.visible = true
	_refresh_hud()

func _select_general(gid: String) -> void:
	if not GameData.GENERALS.has(gid):
		return
	selected_general_id = gid
	var gdef: Dictionary = GameData.GENERALS[gid]
	if general_overlay:
		general_overlay.visible = false
	# Garnison alliée de départ conditionnée par le Général choisi !
	var starts: Array = gdef["start_units"]
	for i in range(starts.size()):
		var utype: String = starts[i]
		var hp_s := 1.20 if (gid == "knight_gen" and (utype == "infantry" or utype == "pikeman" or utype == "knight")) else 1.0
		var z_pos := 38.0 + i * 12.0
		var x_pos := 36.0 if utype != "trebuchet" and utype != "healer" else 28.0
		_spawn_regiment(utype, Vector3(x_pos, 0, z_pos), "defend", hp_s)
	_rebuild_steward_build_buttons()
	sfx.play("horn")
	_begin_round(1)
	_show_banner("%s (%s) prend le commandement !" % [gdef["name"], gdef["title"]], 3.5)

func _begin_round(rnum: int) -> void:
	round_num = rnum
	best_round = maxi(best_round, round_num)
	phase = "deployment"
	deploy_timer = 30.0
	round_gold_earned = 0.0
	round_gold_cap = 350.0 + (round_num - 1) * 75.0
	round_units_created = 0
	round_unit_cap = 3 + mini(5, round_num / 2) + int(_relic_sum("unit_cap"))
	# Map neige retirée pour le moment : Normal ou Nuit uniquement
	var pool := ["clear", "night"]
	var amb: String = pool[randi() % pool.size()]
	world.reset_round_world(amb)

	# Nettoie anciens ennemis
	for i in range(regiments.size() - 1, -1, -1):
		if regiments[i].team == "enemy" or not regiments[i].alive:
			if is_instance_valid(regiments[i]):
				regiments[i].queue_free()
			regiments.remove_at(i)

	# Soigne légèrement les survivants alliés entre les manches, recharge 100% Munitions/Mana & +45 XP survie !
	for r in regiments:
		if r.team == "ally" and r.alive:
			r.heal_and_revive(65.0)
			if r.max_ammo > 0.0:
				r.ammo = r.max_ammo
			if r.add_xp(45.0):
				_show_banner("PROMOTION : %s passe Vétéran %s !" % [r.def["name"], r.get_vet_stars()], 2.8)

	_spawn_round_enemies(round_num)
	draft_overlay.visible = false
	_show_banner("Manche %d — Phase de déploiement (30s) ! Placez vos troupes & lancez le recrutement." % round_num, 4.5)
	_refresh_hud()

func _spawn_round_enemies(rnum: int) -> void:
	var hp_mult := 1.0 + (rnum - 1) * 0.16
	var north_tags: Array[String] = []
	var mid_tags: Array[String] = []
	var south_tags: Array[String] = []
	if rnum == 1:
		_spawn_regiment("orc_infantry", Vector3(148.0, 0, 56.0), "defend", hp_mult)
		mid_tags.append("Orques")
		_spawn_regiment("orc_archer", Vector3(144.0, 0, 24.0), "defend", hp_mult)
		north_tags.append("Archers")
		_spawn_regiment("demon", Vector3(150.0, 0, 88.0), "defend", hp_mult)
		south_tags.append("Démons flanqueurs")
		enemy_reserves = ["demon", "orc_archer", "blood_monster"]
	elif rnum == 2:
		_spawn_regiment("orc_infantry", Vector3(150.0, 0, 52.0), "defend", hp_mult)
		_spawn_regiment("blood_monster", Vector3(152.0, 0, 60.0), "defend", hp_mult)
		mid_tags.append("Orques + Abomination")
		_spawn_regiment("demon", Vector3(148.0, 0, 88.0), "defend", hp_mult)
		south_tags.append("Démons flanqueurs")
		_spawn_regiment("orc_archer", Vector3(144.0, 0, 24.0), "defend", hp_mult)
		north_tags.append("Archers sur colline")
		enemy_reserves = ["demon", "blood_monster", "orc_archer", "orc_infantry"]
	else:
		if rnum % 3 == 0:
			_spawn_regiment("warlord_boss", Vector3(158.0, 0, 56.0), "defend", hp_mult)
			mid_tags.append("BOSS Seigneur de Guerre")
		for i in range(mini(4, 1 + rnum / 2)):
			var lz: float = BattleWorld3D.BRIDGE_ZS[i % 3]
			_spawn_regiment("demon", Vector3(150.0, 0, lz), "defend", hp_mult)
			if i % 3 == 0 and not north_tags.has("Démons"): north_tags.append("Démons")
			elif i % 3 == 2 and not south_tags.has("Démons"): south_tags.append("Démons")
		for i in range(mini(3, 1 + rnum / 2)):
			var lz: float = BattleWorld3D.BRIDGE_ZS[(i + 1) % 3]
			_spawn_regiment("blood_monster", Vector3(154.0, 0, lz), "defend", hp_mult)
			if (i + 1) % 3 == 1 and not mid_tags.has("Abominations"): mid_tags.append("Abominations")
		for i in range(mini(3, 1 + rnum / 3)):
			_spawn_regiment("orc_archer", Vector3(142.0, 0, 24.0 + i * 32.0), "defend", hp_mult)
		if north_tags.is_empty(): north_tags.append("Éclaireurs")
		if mid_tags.is_empty(): mid_tags.append("Horde Orque")
		if south_tags.is_empty(): south_tags.append("Archers")
		enemy_reserves.clear()
		var epool := ["demon", "blood_monster", "orc_infantry", "orc_archer"]
		for i in range(mini(10, 3 + rnum)):
			enemy_reserves.append(epool[i % epool.size()])
	round_scout_text = "ÉCLAIREUR — Nord: %s | Centre: %s | Sud: %s (+%d réserves)" % [
		", ".join(north_tags) if not north_tags.is_empty() else "Calme",
		", ".join(mid_tags) if not mid_tags.is_empty() else "Calme",
		", ".join(south_tags) if not south_tags.is_empty() else "Calme",
		enemy_reserves.size()
	]
	enemy_spawn_timer = 11.0

func _spawn_regiment(type_id: String, pos: Vector3, st: String, hp_scale: float = 1.0) -> Regiment3D:
	var reg := Regiment3D.new()
	units_root.add_child(reg)
	reg.setup(next_reg_id, type_id, pos, st, world, hp_scale)
	next_reg_id += 1
	regiments.append(reg)
	return reg

func _launch_combat() -> void:
	if phase != "deployment":
		return
	phase = "playing"
	deploy_timer = 0.0
	for r in regiments:
		if r.alive and r.team == "enemy":
			_assign_enemy_order(r)
	_show_banner("Manche %d — La bataille commence !" % round_num, 3.0)
	_refresh_hud()

func _assign_enemy_order(r: Regiment3D) -> void:
	if r.def.get("ranged", false):
		r.stance = "defend"
		# Les archers prennent les collines dominantes !
		var hill_z := 18.0 if r.position.z < 40.0 else (92.0 if r.position.z > 72.0 else 54.0)
		r.issue_move(Vector3(114.0, 0, hill_z), world, false)
	elif r.type_id == "demon":
		# Les Démons contournent par les flancs Nord/Sud pour frapper les arrières alliés !
		r.stance = "attack"
		var flank_z := 18.0 if r.position.z < 56.0 else 92.0
		r.issue_move(Vector3(64.0, 0, flank_z), world, false)
		r.issue_move(Vector3(28.0, 0, 56.0), world, true)
	else:
		r.stance = "attack"
		var bz: float = BattleWorld3D.BRIDGE_ZS[randi() % BattleWorld3D.BRIDGE_ZS.size()]
		r.issue_move(Vector3(44.0, 0, bz), world, false)

func _process(delta: float) -> void:
	if banner_timer > 0.0:
		banner_timer -= delta
		if banner_timer <= 0.0:
			lbl_banner.visible = false

	# Prévisualisation 3D au sol quand un sort est en cours de ciblage
	if spell_preview_ring:
		spell_preview_ring.visible = pending_support != ""
		if spell_preview_ring.visible:
			var gpos := rts_cam.screen_to_ground(get_viewport().get_mouse_position(), world)
			spell_preview_ring.position = gpos + Vector3(0, 0.25, 0)

	# Prévisualisation 3D de placement de bâtiment sur le Domaine
	if build_preview_mesh:
		build_preview_mesh.visible = pending_build_type != "" and rts_cam.view_zone == "domaine"
		if build_preview_mesh.visible:
			var bpos := rts_cam.screen_to_ground(get_viewport().get_mouse_position(), world)
			build_preview_mesh.position = Vector3(bpos.x, 1.5, bpos.z)
			var valid := _can_place_domain_building(bpos)
			(build_preview_mesh.material_override as StandardMaterial3D).albedo_color = Color(0.28, 0.92, 0.45, 0.55) if valid else Color(0.95, 0.25, 0.25, 0.55)

	# Rotation douce du Portrait 3D temps réel (façon Broken Arrow)
	if portrait_pivot and is_instance_valid(portrait_pivot):
		portrait_pivot.rotation.y += delta * 0.65

	# En multijoueur, seul l'hôte (J1) simule le combat ; l'invité (J2) reçoit l'état synchronisé par RPC
	if net.is_online and not net.is_host:
		_refresh_hud()
		return

	if paused or phase == "general_select" or phase == "draft" or phase == "defeat":
		return

	var sim_delta := delta * game_speed
	if phase == "deployment":
		deploy_timer -= delta
		lbl_deploy.text = "DÉPLOIEMENT (Manche %d) : %ds — Placez vos troupes !" % [round_num, maxi(0, ceili(deploy_timer))]
		_update_regiment_movement_only(sim_delta)
		if deploy_timer <= 0.0:
			_launch_combat()
		_maybe_broadcast_net_state(delta)
		return

	# Phase de combat active — Rythme tactique (sim_delta) & Or soumis au Cap d'Or par manche !
	_add_gold_capped(_get_gold_per_sec() * sim_delta)
	for k in support_cds.keys():
		if support_cds[k] > 0.0:
			support_cds[k] = maxf(0.0, support_cds[k] - sim_delta)

	_update_domain_production(sim_delta)
	_update_enemy_spawns(sim_delta)
	_update_capture_points(sim_delta)
	_update_regiments_combat(sim_delta)
	_update_projectiles(sim_delta)
	_update_fire_zones(sim_delta)
	_update_telegraphs_and_pings(sim_delta)
	_check_round_end()
	_maybe_broadcast_net_state(delta)
	_refresh_hud()

func _update_regiment_movement_only(delta: float) -> void:
	for r in regiments:
		if not r.alive or r.team != "ally":
			continue
		_step_regiment_move(r, delta)
		r.update_visual_upgrades(_has_any_passive(r.type_id), world.ambiance == "night", _get_eff_range(r))

func _add_gold_capped(amount: float) -> void:
	if amount <= 0.0:
		return
	var cap := _get_effective_gold_cap()
	var rem := maxf(0.0, cap - round_gold_earned)
	var actual := minf(amount, rem)
	gold += actual
	round_gold_earned += actual

func _get_effective_gold_cap() -> float:
	var bonus := 0.0
	for cp in world.capture_points:
		if cp["owner"] == "ally":
			bonus += 35.0
	return round_gold_cap + bonus

func _can_place_domain_building(pos: Vector3) -> bool:
	if not world.is_in_domaine(pos):
		return false
	if pos.distance_to(BattleWorld3D.DOMAINE_PORTAL_POS) < 5.5:
		return false
	for b in domain_buildings:
		if (b.get("pos", Vector3.ZERO) as Vector3).distance_to(pos) < 4.8:
			return false
	return true

func _update_domain_production(delta: float) -> void:
	for b in domain_buildings:
		var def := _get_domain_def(b["type_id"])
		if def.is_empty() or def["produces"] == "" or b["paused"]:
			continue
		if round_units_created >= round_unit_cap:
			continue
		b["progress"] += delta
		if b["progress"] >= float(def["interval"]):
			b["progress"] = 0.0
			round_units_created += 1
			# L'unité recrutée marche physiquement du bâtiment vers le Portail du Domaine !
			var start_p: Vector3 = b.get("pos", BattleWorld3D.DOMAINE_CENTER) + Vector3(2.2, 0.0, 0.0)
			var mnode := MeshInstance3D.new()
			var cap := CapsuleMesh.new()
			cap.radius = 0.42
			cap.height = 1.4
			mnode.mesh = cap
			var mat := StandardMaterial3D.new()
			mat.albedo_color = Color(0.35, 0.78, 1.0)
			mat.emission_enabled = true
			mat.emission = Color(0.25, 0.65, 1.0)
			mat.emission_energy_multiplier = 0.8
			mnode.material_override = mat
			mnode.position = Vector3(start_p.x, 0.7, start_p.z)
			units_root.add_child(mnode)
			domaine_marchers.append({"node": mnode, "type_id": def["produces"], "pos": start_p})

	# Marche vers le Portail du Domaine -> Téléportation vers le Portail du Front !
	for i in range(domaine_marchers.size() - 1, -1, -1):
		var m: Dictionary = domaine_marchers[i]
		var mp: Vector3 = m["pos"]
		var to_p := BattleWorld3D.DOMAINE_PORTAL_POS - mp
		to_p.y = 0.0
		var d := to_p.length()
		if d <= 1.6:
			if is_instance_valid(m["node"]):
				m["node"].queue_free()
			domaine_marchers.remove_at(i)
			Effects3D.spawn_rally_wave(fx_root, BattleWorld3D.DOMAINE_PORTAL_POS, 4.0)
			Effects3D.spawn_rally_wave(fx_root, BattleWorld3D.FRONT_PORTAL_POS, 5.0)
			sfx.play("heal")
			var spawn_p := BattleWorld3D.FRONT_PORTAL_POS + Vector3(3.2, 0.0, randf_range(-2.0, 2.0))
			var reg := _spawn_regiment(m["type_id"], spawn_p, "attack")
			reg.issue_move(Vector3(42.0, 0, 56.0), world, false)
			_show_banner("Portail : %s téléporté(s) sur le Front !" % reg.def["name"], 2.4)
		else:
			mp += to_p.normalized() * 8.5 * delta
			m["pos"] = mp
			if is_instance_valid(m["node"]):
				(m["node"] as Node3D).position = Vector3(mp.x, 0.75 + absf(sin(Time.get_ticks_msec() * 0.012)) * 0.25, mp.z)

func _update_enemy_spawns(delta: float) -> void:
	if enemy_reserves.is_empty():
		return
	enemy_spawn_timer -= delta
	if enemy_spawn_timer <= 0.0:
		enemy_spawn_timer = maxf(7.5, 13.0 - round_num * 0.6)
		var etype: String = enemy_reserves.pop_front()
		var bz: float = BattleWorld3D.BRIDGE_ZS[randi() % BattleWorld3D.BRIDGE_ZS.size()]
		var hp_mult := 1.0 + (round_num - 1) * 0.16
		var reg := _spawn_regiment(etype, Vector3(160.0, 0, bz), "attack", hp_mult)
		_assign_enemy_order(reg)

func _update_capture_points(delta: float) -> void:
	for cp in world.capture_points:
		var allies := 0
		var enemies := 0
		for r in regiments:
			if not r.alive:
				continue
			if r.position.distance_squared_to(cp["pos"]) <= 36.0:
				if r.team == "ally":
					allies += 1
				else:
					enemies += 1
		if allies > enemies:
			cp["progress"] = minf(100.0, cp["progress"] + 24.0 * delta)
			if cp["progress"] >= 100.0 and cp["owner"] != "ally":
				cp["owner"] = "ally"
				_set_cp_color(cp, Color(0.25, 0.62, 1.0))
				_show_banner("Point capturé (Dépôt Avancé) : %s (+1,2 Or/s & Ravitaillement) !" % cp["name"], 2.5)
		elif enemies > allies:
			cp["progress"] = maxf(-100.0, cp["progress"] - 24.0 * delta)
			if cp["progress"] <= -100.0 and cp["owner"] != "enemy":
				cp["owner"] = "enemy"
				_set_cp_color(cp, Color(0.95, 0.25, 0.25))
		# Les points stratégiques alliés font office de Dépôts Avancés (rechargent flèches/mana) !
		if cp["owner"] == "ally":
			for r in regiments:
				if r.alive and r.team == "ally" and r.max_ammo > 0.0 and r.position.distance_squared_to(cp["pos"]) <= 144.0:
					r.refill_ammo(1.25 * delta)

func _set_cp_color(cp: Dictionary, col: Color) -> void:
	var rmat: StandardMaterial3D = cp["ring_mat"]
	var fmat: StandardMaterial3D = cp["flag_mat"]
	rmat.albedo_color = Color(col.r, col.g, col.b, 0.78)
	rmat.emission = col
	fmat.albedo_color = col

func _update_regiments_combat(delta: float) -> void:
	var night := world.ambiance == "night"
	for r in regiments:
		if not r.alive:
			continue

		if r.rally_buff_timer > 0.0:
			r.rally_buff_timer = maxf(0.0, r.rally_buff_timer - delta)
			r.morale = minf(100.0, r.morale + 18.0 * delta)
		else:
			r.morale = minf(100.0, r.morale + 2.4 * delta)
		if r.frost_timer > 0.0:
			r.frost_timer = maxf(0.0, r.frost_timer - delta)
		if r.stealth_reveal_timer > 0.0:
			r.stealth_reveal_timer = maxf(0.0, r.stealth_reveal_timer - delta)

		# Régénération arcanique des Golems de Mana (Doctrine Général Lyra)
		if r.team == "ally" and r.def.get("is_golem", false) and selected_general_id == "mage_gen":
			var reg_rate := 20.0 if unlocked_passives.has("gol_crystal") else 10.0
			r.heal_and_revive(reg_rate * delta)

		# Déroute si moral < 18 %, regroupement à 45 %
		if r.morale < 18.0 and not r.routed and not r.def.get("is_boss", false) and r.garrison_tower_id == "":
			r.routed = true
			r.stance = "retreat"
			var flee_x := 20.0 if r.team == "ally" else 160.0
			r.issue_move(Vector3(flee_x, 0, r.position.z), world, false)
			if r.team == "ally":
				_show_banner("%s en DÉROUTE ! Envoyez le Cor ou un Chariot !" % r.def["name"], 2.4)
		elif r.routed and r.morale >= 45.0:
			r.routed = false
			r.stance = "defend"

		# Boss : Frappe sismique télégraphiée au sol (cercle rouge 3D esquivable !)
		if r.def.get("is_boss", false):
			r.boss_slam_cd -= delta
			if r.boss_slam_cd <= 0.0:
				var near_ally := _find_nearest_enemy(r, 16.0)
				if near_ally:
					r.boss_slam_cd = 7.5
					_spawn_boss_telegraph(near_ally.position, 7.5, 130.0, 2.4)
					_show_banner("Le Seigneur de Guerre prépare une Frappe Sismique — ESQUIVEZ !", 2.4)

		# Bonus Cohésion / Rempart entre régiments du même type proches (<= 11m)
		r.cohesion_bonus = false
		for other in regiments:
			if other == r or not other.alive or other.team != r.team or other.type_id != r.type_id:
				continue
			if other.position.distance_squared_to(r.position) <= 121.0:
				r.cohesion_bonus = true
				break

		# Furtivité en forêt (pour toutes les unités hors Boss)
		r.is_stealthed = (not r.def.get("is_boss", false)) and r.stealth_reveal_timer <= 0.0 and world.is_in_forest(r.position)

		# Visibilité des ennemis furtifs (détectés à 1/3 du champ de vision allié)
		if r.team == "enemy":
			var visible_to_ally := not r.is_stealthed
			if r.is_stealthed:
				for a in regiments:
					if a.alive and a.team == "ally":
						var det := float(a.def.get("vision", 18.0)) / 3.0
						if a.position.distance_to(r.position) <= det:
							visible_to_ally = true
							break
			r.visible = visible_to_ally

		# Sanctuaire de Soin statique & Chariot de Ravitaillement mobile : soignent, raniment & remontent le moral !
		if r.def.get("is_healer", false) or r.def.get("is_logistics", false):
			var hrad := float(r.def.get("heal_radius", 11.5)) * (1.3 if (r.type_id == "healer" and unlocked_passives.has("hea_sanctuary")) else 1.0)
			var hrate := float(r.def.get("heal_per_sec", 18.0)) * (1.5 if (r.type_id == "healer" and unlocked_passives.has("hea_sanctuary")) else 1.0)
			var ammo_rate := 3.8 if r.def.get("is_logistics", false) else 1.6
			for a in regiments:
				if a.alive and a.team == r.team and a != r and a.position.distance_to(r.position) <= hrad:
					a.morale = minf(100.0, a.morale + 14.0 * delta)
					a.refill_ammo(ammo_rate * delta)
					if a.heal_and_revive(hrate * delta) and randf() < delta * 2.2:
						Effects3D.spawn_heal_sparkle(fx_root, a.position)
			if r.def.get("is_logistics", false):
				var mv := _step_regiment_move(r, delta)
				r.play_anim_state("walk" if mv else "idle")
			r.update_visual_upgrades(_has_any_passive(r.type_id), night, 0.0)
			continue

		# Attaque d'une tour ennemie ciblée
		if r.target_tower_id != "":
			var tw := _get_tower_by_id(r.target_tower_id)
			if tw.is_empty() or tw["destroyed"]:
				r.target_tower_id = ""
			else:
				var td := r.position.distance_to(tw["pos"])
				var er := _get_eff_range(r)
				if td <= er + 3.2:
					r.waypoints.clear()
					for s in r.soldiers:
						if not s["alive"]:
							continue
						s["cd"] = maxf(0.0, s["cd"] - delta)
						if s["cd"] <= 0.0:
							s["cd"] = float(r.def.get("cooldown", 1.2))
							r.trigger_attack_lunge(s)
							var destroyed := world.damage_tower(tw, _get_eff_damage(r), r.def.get("is_siege", false) or r.def.get("proj", "") == "fireball")
							Effects3D.spawn_hit_spark(fx_root, tw["pos"] + Vector3(0, 3.0, 0), Color(1.0, 0.55, 0.2))
							if destroyed:
								Effects3D.spawn_fire_explosion(fx_root, tw["pos"], 7.5)
								sfx.play("fire")
								gold += 70.0
								_show_banner("Tour ennemie détruite ! (+70 Or)", 2.8)
								for g in regiments:
									if g.alive and g.garrison_tower_id == tw["id"]:
										g.exit_garrison(world)
								r.target_tower_id = ""
								break
					continue

		var eff_range := _get_eff_range(r)
		r.update_visual_upgrades(_has_any_passive(r.type_id), night, eff_range)

		var moving := _step_regiment_move(r, delta)
		r.play_anim_state("walk" if moving else "idle")

		# Entrée en garnison UNIQUEMENT une fois arrivé au pied de la tour !
		if r.pending_garrison_tower_id != "":
			var ptw := _get_tower_by_id(r.pending_garrison_tower_id)
			if ptw.is_empty() or ptw["destroyed"]:
				r.pending_garrison_tower_id = ""
			elif r.position.distance_to(ptw["pos"]) <= 4.6:
				r.enter_garrison(ptw)
				sfx.play("order")
				_show_banner("%s entré en GARNISON (+45%% Armure, +25%% Portée) !" % r.def["name"], 2.4)
				_refresh_hud()
				continue

		# Auto-attaque automatique dès qu'un ennemi visible est à portée (sauf Repli ou Cessez-le-feu) !
		if r.stance == "retreat" or r.hold_fire:
			continue

		var search_r := maxf(eff_range + 2.0, float(r.def.get("aggro", 14.0)) if (r.stance == "attack" and r.garrison_tower_id == "") else eff_range + 2.0)
		var target := _find_nearest_enemy(r, search_r)
		if target and r.stance == "attack" and not moving and r.garrison_tower_id == "" and r.position.distance_to(target.position) > eff_range * 0.9:
			var dir := (target.position - r.position)
			dir.y = 0.0
			if dir.length() > 0.1:
				var spd := _get_eff_speed(r) * 0.85
				var nx := r.position.x + dir.normalized().x * spd * delta
				var nz := r.position.z + dir.normalized().z * spd * delta
				if not world.is_water_at(nx, nz):
					r.position = Vector3(nx, lerpf(r.position.y, world.get_height_at(nx, nz), clampf(delta * 10.0, 0.0, 1.0)), nz)
					moving = true

		# En garnison, seules les unités à distance tirent ; les unités à sec de munitions ne tirent plus !
		var has_ammo: bool = (r.max_ammo <= 0.0) or (r.ammo >= 0.5)
		var can_fire_here: bool = has_ammo and ((r.garrison_tower_id == "") or bool(r.def.get("ranged", false)))
		if target and can_fire_here and r.position.distance_to(target.position) <= eff_range + 1.8:
			var look_dir := target.position - r.position
			look_dir.y = 0.0
			if look_dir.length() > 0.1:
				var yaw_ang := atan2(look_dir.x, look_dir.z)
				for s in r.soldiers:
					if s["alive"]:
						var sn: Node3D = s["node"]
						sn.rotation.y = lerp_angle(sn.rotation.y, yaw_ang, clampf(delta * 14.0, 0.0, 1.0))

			var windup_dur := float(r.def.get("windup", 0.0))
			for s in r.soldiers:
				if not s["alive"]:
					continue
				s["cd"] = maxf(0.0, s["cd"] - delta)
				if s["cd"] > 0.0:
					continue
				if windup_dur > 0.0:
					if moving:
						s["windup"] = 0.0
						continue
					s["windup"] += delta
					if s["windup"] < windup_dur:
						continue
					s["windup"] = 0.0
				_fire_soldier_attack(r, s, target)
		else:
			for s in r.soldiers:
				s["windup"] = 0.0

func _step_regiment_move(r: Regiment3D, delta: float) -> bool:
	if r.waypoints.is_empty():
		return false
	var wp: Vector3 = r.waypoints[0]
	var to_wp := Vector3(wp.x - r.position.x, 0.0, wp.z - r.position.z)
	var dist := to_wp.length()
	if dist < 0.8:
		r.waypoints.pop_front()
		return false
	var spd := _get_eff_speed(r)
	var step := minf(dist, spd * delta)
	var dir := to_wp / dist
	r.position.x += dir.x * step
	r.position.z += dir.z * step
	r.facing = Vector3(dir.x, 0.0, dir.z).normalized()
	var target_y := world.get_height_at(r.position.x, r.position.z)
	r.position.y = lerpf(r.position.y, target_y, clampf(delta * 12.0, 0.0, 1.0))

	var yaw_ang := atan2(dir.x, dir.z)
	for s in r.soldiers:
		if not s["alive"]:
			continue
		s["phase"] += delta * (spd * 1.45)
		var sn: Node3D = s["node"]
		sn.rotation.y = lerp_angle(sn.rotation.y, yaw_ang, clampf(delta * 12.0, 0.0, 1.0))
		var wpos: Vector3 = r.position + s["offset"]
		var desired_sy := (world.get_height_at(wpos.x, wpos.z) - r.position.y) + absf(sin(s["phase"])) * 0.16
		sn.position.y = lerpf(sn.position.y, desired_sy, clampf(delta * 14.0, 0.0, 1.0))
	return true

func _find_nearest_enemy(attacker: Regiment3D, max_dist: float) -> Regiment3D:
	var best: Regiment3D = null
	var best_d := max_dist
	var det_dist := float(attacker.def.get("vision", 18.0)) / 3.0
	for other in regiments:
		if not other.alive or other.team == attacker.team:
			continue
		var d := attacker.position.distance_to(other.position)
		if other.is_stealthed and d > det_dist:
			continue
		if d < best_d and world.has_line_of_sight(attacker.position, other.position):
			best_d = d
			best = other
	return best

func _fire_soldier_attack(attacker: Regiment3D, s: Dictionary, target: Regiment3D) -> void:
	# Tirer révèle temporairement une unité furtive pendant 3,5s !
	if attacker.is_stealthed:
		attacker.stealth_reveal_timer = 3.5
		attacker.is_stealthed = false

	var cd_mult := 1.0 * attacker.get_vet_cd_mult()
	if attacker.team == "ally":
		if attacker.type_id == "archer" and unlocked_passives.has("arc_quickdraw"):
			cd_mult *= 0.78
		if attacker.cohesion_bonus and attacker.type_id == "archer":
			cd_mult *= 0.85
		if attacker.max_ammo > 0.0:
			var cost_per_shot := 1.0 / maxf(1.0, float(attacker.def["count"]) * 0.5)
			attacker.ammo = maxf(0.0, attacker.ammo - cost_per_shot)
		if attacker.add_xp(5.5):
			_show_banner("PROMOTION : %s passe Vétéran %s !" % [attacker.def["name"], attacker.get_vet_stars()], 2.6)
	if attacker.frost_timer > 0.0:
		cd_mult *= 1.55
	s["cd"] = float(attacker.def.get("cooldown", 1.1)) * cd_mult * randf_range(0.92, 1.08)
	attacker.trigger_attack_lunge(s)

	var dmg := _get_eff_damage(attacker)
	var elev_diff := world.get_elevation_level(attacker.position.x, attacker.position.z) - world.get_elevation_level(target.position.x, target.position.z)
	if elev_diff > 0:
		dmg *= 1.0 + elev_diff * 0.15
	var anti := float(attacker.def.get("anti_monster", 1.0)) if target.def.get("is_monster", false) else 1.0

	if attacker.def.get("ranged", false):
		var start_p: Vector3 = attacker.position + s["offset"] + Vector3(0, 1.3, 0)
		var end_p := target.position + Vector3(randf_range(-1.0, 1.0), 1.0, randf_range(-1.0, 1.0))
		var pnode := MeshInstance3D.new()
		var is_fire: bool = attacker.def.get("proj", "arrow") == "fireball"
		var sm := SphereMesh.new()
		sm.radius = 0.32 if is_fire else 0.12
		sm.height = sm.radius * 2.0
		pnode.mesh = sm
		var pmat := StandardMaterial3D.new()
		pmat.albedo_color = Color(1.0, 0.45, 0.1) if is_fire else Color(0.98, 0.96, 0.85)
		pmat.emission_enabled = true
		pmat.emission = pmat.albedo_color
		pmat.emission_energy_multiplier = 2.5 if is_fire else 1.2
		pnode.material_override = pmat
		pnode.position = start_p
		if is_fire:
			var fl := OmniLight3D.new()
			fl.light_color = Color(1.0, 0.5, 0.15)
			fl.light_energy = 2.0
			fl.omni_range = 6.0
			pnode.add_child(fl)
		fx_root.add_child(pnode)

		if attacker.team == "ally":
			sfx.play("fire" if is_fire else "bow")
		projectiles.append({
			"node": pnode, "start": start_p, "end": end_p, "t": 0.0,
			"dur": clampf(start_p.distance_to(end_p) / (24.0 if is_fire else 32.0), 0.2, 1.1),
			"dmg": dmg, "anti": anti, "team": attacker.team, "target": target,
			"splash": float(attacker.def.get("splash", 0.0)) * (1.35 if unlocked_passives.has("mag_arcanecore") else 1.0),
			"leaves_fire": attacker.def.get("leaves_fire", false),
			"burns_forest": attacker.team == "ally" and attacker.type_id == "mage" and unlocked_passives.has("mag_wildfire"),
		})
	else:
		if attacker.team == "ally":
			sfx.play("sword")
		Effects3D.spawn_hit_spark(fx_root, target.position, Color(1.0, 0.85, 0.35) if attacker.team == "ally" else Color(1.0, 0.35, 0.35))
		var armor_b := _relic_sum("all_armor") if target.team == "ally" else 0.0
		if target.team == "ally" and selected_general_id == "knight_gen" and target.formation == "shieldwall":
			armor_b += 0.12
		# Calcul de Prise de Flanc (+30%) et Attaque dans le Dos (+60% + choc de moral)
		var to_atk := (attacker.position - target.position)
		to_atk.y = 0.0
		var flank_mult := 1.0
		var morale_shock := 0.0
		if to_atk.length() > 0.1 and target.facing.length() > 0.1:
			var dot := target.facing.normalized().dot(to_atk.normalized())
			if dot < -0.45:
				flank_mult = 1.60 * float(attacker.def.get("backstab_mult", 1.0))
				morale_shock = 12.0
				if attacker.team == "ally" and selected_general_id == "archer_gen":
					flank_mult += 0.25
			elif dot < 0.25:
				flank_mult = 1.30
				morale_shock = 5.0
				if attacker.team == "ally" and selected_general_id == "archer_gen":
					flank_mult += 0.15
		var splash := float(attacker.def.get("splash", 0.0))
		if splash > 0.0:
			_apply_splash(target.position, splash, dmg, attacker.team)
		else:
			target.apply_damage(dmg, armor_b, anti, false, flank_mult, morale_shock)
			if not target.alive and target.team == "enemy":
				_add_gold_capped(float(target.def.get("bounty", 35)))
				if attacker.add_xp(45.0):
					_show_banner("PROMOTION : %s passe Vétéran %s !" % [attacker.def["name"], attacker.get_vet_stars()], 2.6)

func _update_projectiles(delta: float) -> void:
	for i in range(projectiles.size() - 1, -1, -1):
		var p: Dictionary = projectiles[i]
		p["t"] += delta / p["dur"]
		var node: Node3D = p["node"]
		if p["t"] >= 1.0:
			if p["splash"] > 0.0:
				Effects3D.spawn_fire_explosion(fx_root, p["end"], p["splash"])
				_apply_splash(p["end"], p["splash"], p["dmg"], p["team"])
			elif is_instance_valid(p["target"]) and p["target"].alive:
				var armor_b := _relic_sum("all_armor") if p["target"].team == "ally" else 0.0
				p["target"].apply_damage(p["dmg"], armor_b, p["anti"])
				if not p["target"].alive and p["target"].team == "enemy":
					gold += float(p["target"].def.get("bounty", 35))
			if p.get("leaves_fire", false):
				_spawn_fire_zone(p["end"], 3.4, p["team"], 10.0, 3.8)
			# Passif Mage : Incendie Forestier !
			if p["burns_forest"] and world.is_in_forest(p["end"]):
				var burned := world.burn_forest_at(p["end"], 6.8)
				if burned > 0:
					_spawn_fire_zone(p["end"], 5.8, p["team"], 16.0, 5.5)
					_show_banner("Incendie Forestier ! (%d arbres brûlés — furtivité brisée)" % burned, 2.5)
			if is_instance_valid(node):
				node.queue_free()
			projectiles.remove_at(i)
		else:
			var t: float = p["t"]
			var pos: Vector3 = (p["start"] as Vector3).lerp(p["end"], t)
			pos.y += sin(t * PI) * 2.6
			if is_instance_valid(node):
				node.position = pos

func _apply_splash(center: Vector3, radius: float, raw_dmg: float, attacker_team: String) -> void:
	for r in regiments:
		if not r.alive or r.team == attacker_team:
			continue
		if r.position.distance_to(center) <= radius + 1.5:
			var armor_b := _relic_sum("all_armor") if r.team == "ally" else 0.0
			r.apply_damage(raw_dmg, armor_b, 1.0, true)
			if not r.alive and r.team == "enemy":
				_add_gold_capped(float(r.def.get("bounty", 35)))

func _spawn_fire_zone(pos: Vector3, radius: float, team: String, dps: float, dur: float) -> void:
	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.25
	disc.mesh = cyl
	disc.position = Vector3(pos.x, world.get_height_at(pos.x, pos.z) + 0.15, pos.z)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.38, 0.08, 0.55)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.35, 0.05)
	mat.emission_energy_multiplier = 2.0
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	disc.material_override = mat
	var fl := OmniLight3D.new()
	fl.light_color = Color(1.0, 0.45, 0.1)
	fl.light_energy = 2.6
	fl.omni_range = radius * 2.2
	fl.position.y = 1.5
	disc.add_child(fl)
	fx_root.add_child(disc)
	fire_zones.append({"node": disc, "pos": pos, "radius": radius, "team": team, "dps": dps, "timer": dur})

func _update_fire_zones(delta: float) -> void:
	for i in range(fire_zones.size() - 1, -1, -1):
		var f: Dictionary = fire_zones[i]
		f["timer"] -= delta
		for r in regiments:
			if r.alive and r.team != f["team"] and r.position.distance_to(f["pos"]) <= f["radius"] + 1.2:
				r.apply_damage(f["dps"] * delta, 0.0, 1.0)
		if f["timer"] <= 0.0:
			if is_instance_valid(f["node"]):
				f["node"].queue_free()
			fire_zones.remove_at(i)

func _check_round_end() -> void:
	var allies_alive := 0
	var enemies_alive := 0
	for r in regiments:
		if not r.alive:
			continue
		if r.team == "ally":
			allies_alive += 1
		else:
			enemies_alive += 1
	if allies_alive == 0:
		phase = "defeat"
		_show_banner("Défaite à la Manche %d (Record : %d) — Cliquez sur Recommencer !" % [round_num, best_round], 99.0)
	elif enemies_alive == 0 and enemy_reserves.is_empty():
		gold += 110.0 + round_num * 25.0
		_open_roguelike_draft()

func _open_roguelike_draft() -> void:
	phase = "draft"
	draft_picked = -1
	draft_rerolled = [false, false, false]
	draft_choices.clear()
	var pool: Array[String] = []
	for c in GameData.ROGUELIKE_CARDS:
		pool.append(c["id"])
	pool.shuffle()
	for i in range(mini(3, pool.size())):
		draft_choices.append(pool[i])
	lbl_draft_title.text = "Manche %d remportée ! Choisissez 1 évolution (1 Roll par carte)" % round_num
	_rebuild_draft_ui()
	draft_overlay.visible = true

func _rebuild_draft_ui() -> void:
	for ch in draft_cards_box.get_children():
		ch.queue_free()
	for i in range(draft_choices.size()):
		var card := _get_card_def(draft_choices[i])
		var panel := _make_wood_panel()
		panel.custom_minimum_size = Vector2(230, 210)
		var vb := VBoxContainer.new()
		vb.alignment = BoxContainer.ALIGNMENT_CENTER
		panel.add_child(vb)

		var cat := Label.new()
		cat.text = card["cat"].to_upper()
		cat.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		cat.add_theme_color_override("font_color", Color(0.95, 0.78, 0.35))
		vb.add_child(cat)

		var title := Label.new()
		title.text = card["name"]
		title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		title.add_theme_font_size_override("font_size", 17)
		vb.add_child(title)

		var desc := Label.new()
		desc.text = card["desc"]
		desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		desc.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		desc.custom_minimum_size = Vector2(195, 70)
		vb.add_child(desc)

		var hb := HBoxContainer.new()
		hb.alignment = BoxContainer.ALIGNMENT_CENTER
		vb.add_child(hb)

		var btn_pick := Button.new()
		btn_pick.text = "Choisi" if draft_picked == i else "Choisir"
		btn_pick.disabled = draft_picked != -1
		var idx := i
		btn_pick.pressed.connect(func():
			draft_picked = idx
			_apply_relic(draft_choices[idx])
			_rebuild_draft_ui()
		)
		hb.add_child(btn_pick)

		var btn_roll := Button.new()
		btn_roll.text = "Roll (%d)" % (0 if draft_rerolled[i] else 1)
		btn_roll.disabled = draft_picked != -1 or draft_rerolled[i]
		btn_roll.pressed.connect(func():
			var cands: Array[String] = []
			for c in GameData.ROGUELIKE_CARDS:
				if not draft_choices.has(c["id"]):
					cands.append(c["id"])
			if cands.size() > 0:
				draft_choices[idx] = cands[randi() % cands.size()]
				draft_rerolled[idx] = true
				_rebuild_draft_ui()
		)
		hb.add_child(btn_roll)
		draft_cards_box.add_child(panel)

	btn_next_round.disabled = draft_picked == -1

func _apply_relic(card_id: String) -> void:
	active_relics.append(card_id)
	var card := _get_card_def(card_id)
	var m: Dictionary = card.get("mod", {})
	if m.has("instant_gold"):
		gold += float(m["instant_gold"])
	if m.has("spawn"):
		_spawn_regiment(m["spawn"], Vector3(24.0, 0, 38.0), "attack")

# --- ENTRÉES SOURIS & CLAVIER (Sélection, Clic droit Ordres + Shift File, Clic droit glissé 360°) ---
func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed:
		var ke := event as InputEventKey
		if ke.ctrl_pressed:
			match ke.keycode:
				KEY_1: _assign_control_group(1); return
				KEY_2: _assign_control_group(2); return
				KEY_3: _assign_control_group(3); return
				KEY_4: _assign_control_group(4); return
		match ke.keycode:
			KEY_F1: _select_control_group(1)
			KEY_F2: _select_control_group(2)
			KEY_F3: _select_control_group(3)
			KEY_F4: _select_control_group(4)
			KEY_1: _set_selected_stance("attack")
			KEY_2: _set_selected_stance("defend")
			KEY_3: _set_selected_stance("retreat")
			KEY_C: rts_cam.reset_view()
			KEY_TAB: _set_role("steward" if active_role == "commander" else "commander")
			KEY_SPACE: paused = not paused

	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_WHEEL_UP:
			rts_cam.zoom_by(1.0)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			rts_cam.zoom_by(-1.0)
		elif mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.pressed:
				if rts_cam.view_zone == "domaine":
					var dpos := rts_cam.screen_to_ground(mb.position, world)
					if pending_build_type != "":
						if _can_place_domain_building(dpos):
							_place_domain_building_at(pending_build_type, dpos)
							pending_build_type = ""
						else:
							_show_banner("Emplacement invalide sur le Domaine !", 1.8)
						return
					# Cliquer sur un bâtiment du Domaine bascule sa PAUSE / PRODUCTION !
					for b in domain_buildings:
						if (b.get("pos", Vector3.ZERO) as Vector3).distance_to(dpos) <= 3.5:
							var bdef := _get_domain_def(b["type_id"])
							if bdef.get("produces", "") != "":
								b["paused"] = not b["paused"]
								sfx.play("order")
								_show_banner("%s : %s" % [bdef["name"], "EN PAUSE" if b["paused"] else "RECRUTEMENT ACTIF"], 1.8)
								_refresh_hud()
							return
					return
				var mm_hit = overlay_2d.minimap_to_world(mb.position)
				if mm_hit != null:
					rts_cam.target_pos = mm_hit
					return
				if mb.alt_pressed:
					var ppos := rts_cam.screen_to_ground(mb.position, world)
					_spawn_coop_ping(ppos, "Signal Commandant !" if active_role == "commander" else "Renfort / Soutien !")
					return
				if pending_support != "":
					_trigger_support_at(rts_cam.screen_to_ground(mb.position, world))
					return
				left_drag_start = mb.position
				left_dragging = true
				overlay_2d.is_dragging = true
				overlay_2d.drag_rect = Rect2(mb.position, Vector2.ZERO)
			else:
				if left_dragging:
					left_dragging = false
					overlay_2d.is_dragging = false
					_finish_left_selection(left_drag_start, mb.position, mb.shift_pressed)
		elif mb.button_index == MOUSE_BUTTON_RIGHT:
			if mb.pressed:
				pending_support = ""
				if pending_build_type != "":
					pending_build_type = ""
					_show_banner("Placement de bâtiment annulé.", 1.5)
					return
				if mb.ctrl_pressed and rts_cam.view_zone == "front" and not _get_selected_allies().is_empty():
					frontline_dragging = true
					frontline_world_start = rts_cam.screen_to_ground(mb.position, world)
					frontline_world_end = frontline_world_start
					return
				right_drag_start = mb.position
				right_dragging = true
				right_moved = false
			else:
				if frontline_dragging:
					frontline_dragging = false
					frontline_world_end = rts_cam.screen_to_ground(mb.position, world)
					_issue_frontline_order(frontline_world_start, frontline_world_end, mb.shift_pressed)
				elif right_dragging:
					right_dragging = false
					if not right_moved:
						_issue_right_click_order(mb.position, mb.shift_pressed)

	elif event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		if left_dragging:
			var tl := Vector2(minf(left_drag_start.x, mm.position.x), minf(left_drag_start.y, mm.position.y))
			var sz := (mm.position - left_drag_start).abs()
			overlay_2d.drag_rect = Rect2(tl, sz)
		if frontline_dragging:
			frontline_world_end = rts_cam.screen_to_ground(mm.position, world)
		if right_dragging:
			if mm.position.distance_to(right_drag_start) > 8.0:
				right_moved = true
			if right_moved:
				rts_cam.rotate_by_drag(mm.relative)

func _assign_control_group(gid: int) -> void:
	var sel := _get_selected_allies()
	if sel.is_empty():
		return
	for r in regiments:
		if r.control_group == gid:
			r.control_group = 0
	for r in sel:
		r.control_group = gid
	sfx.play("order")
	_show_banner("Groupe [G%d] assigné (%d régiment(s)) — Rappel : F%d ou bouton G%d" % [gid, sel.size(), gid, gid], 2.4)
	_refresh_hud()

func _select_control_group(gid: int) -> void:
	var found: Array[Regiment3D] = []
	for r in regiments:
		if r.alive and r.team == "ally" and r.control_group == gid:
			found.append(r)
	if found.is_empty():
		return
	inspected_enemy = null
	for r in regiments:
		r.set_selected(r.control_group == gid and r.alive and r.team == "ally")
	sfx.play("select")
	_refresh_hud()

func _issue_frontline_order(p1: Vector3, p2: Vector3, append_queue: bool) -> void:
	var sel := _get_selected_allies()
	if sel.is_empty():
		return
	var span := p2 - p1
	span.y = 0.0
	if span.length() < 2.5:
		return
	# Orientation perpendiculaire à la ligne glissée (façon Total War / Broken Arrow) !
	var line_dir := span.normalized()
	var face_dir := Vector3(-line_dir.z, 0.0, line_dir.x).normalized()
	var n := sel.size()
	for i in range(n):
		var t := 0.5 if n == 1 else float(i) / float(n - 1)
		var pos := p1.lerp(p2, t)
		sel[i].issue_move(pos, world, append_queue)
		sel[i].facing = face_dir
	sfx.play("order")
	_show_banner("Ligne de front déployée (%d régiments orientés) !" % n, 2.0)

func _finish_left_selection(p1: Vector2, p2: Vector2, shift: bool) -> void:
	var box := Rect2(Vector2(minf(p1.x, p2.x), minf(p1.y, p2.y)), (p2 - p1).abs())
	inspected_enemy = null
	if not shift:
		for r in regiments:
			r.set_selected(false)

	if box.size.length() < 10.0:
		var gpos := rts_cam.screen_to_ground(p2, world)
		var best_ally: Regiment3D = null
		var best_d := 4.0
		for r in regiments:
			if r.alive and r.team == "ally":
				var d := r.position.distance_to(gpos)
				if d < best_d:
					best_d = d
					best_ally = r
		if best_ally:
			best_ally.set_selected(true)
		else:
			# Inspection en lecture seule d'une unité ennemie au clic gauche !
			var best_e: Regiment3D = null
			var best_ed := 4.5
			for r in regiments:
				if r.alive and r.team == "enemy" and r.visible:
					var d := r.position.distance_to(gpos)
					if d < best_ed:
						best_ed = d
						best_e = r
			inspected_enemy = best_e
	else:
		var cam := rts_cam.camera
		for r in regiments:
			if not r.alive or r.team != "ally":
				continue
			if cam.is_position_behind(r.position):
				continue
			var sp := cam.unproject_position(r.position)
			if box.has_point(sp):
				r.set_selected(true)
	_refresh_hud()

func _issue_right_click_order(screen_pos: Vector2, append_queue: bool) -> void:
	var sel := _get_selected_allies()
	if sel.is_empty():
		return
	var dest := rts_cam.screen_to_ground(screen_pos, world)
	if not append_queue:
		var tw := world.find_tower_at(dest, 4.8)
		if not tw.is_empty():
			if tw["team"] == "ally":
				var lead := sel[0]
				# Bloque le déplacement direct de bâtiment en bâtiment !
				if lead.garrison_tower_id != "":
					_show_banner("Sortez d'abord de votre garnison avant d'entrer dans une autre tour !", 2.4)
					return
				# Marche jusqu'au pied du bâtiment avant d'y entrer !
				lead.issue_move(tw["pos"], world, false)
				lead.pending_garrison_tower_id = tw["id"]
				sfx.play("order")
				_show_banner("%s se dirige vers la tour pour entrer en garnison..." % lead.def["name"], 2.0)
				_refresh_hud()
				return
			elif tw["team"] == "enemy":
				for r in sel:
					r.issue_move(tw["pos"], world, false)
					r.target_tower_id = tw["id"]
				sfx.play("order")
				_show_banner("Assaut sur la tour ennemie !", 2.0)
				return
	sfx.play("order")
	for i in range(sel.size()):
		var ang := (float(i) / maxf(1.0, float(sel.size()))) * TAU
		var spread := 0.0 if sel.size() == 1 else 3.2
		var off := Vector3(cos(ang) * spread, 0.0, sin(ang) * spread)
		sel[i].issue_move(dest + off, world, append_queue)

func _trigger_support_at(pos: Vector3) -> void:
	var sid := pending_support
	pending_support = ""
	if net.is_online and not net.is_host:
		rpc_id(1, "rpc_cast_support", sid, pos)
		return
	_execute_support(sid, pos)

@rpc("any_peer", "call_local", "reliable")
func rpc_cast_support(sid: String, pos: Vector3) -> void:
	if net.is_online and not net.is_host:
		return
	_execute_support(sid, pos)

func _execute_support(sid: String, pos: Vector3) -> void:
	if support_cds.get(sid, 1.0) > 0.0:
		return
	support_cds[sid] = 150.0 # Recharge 2m30 !
	if sid == "volley":
		Effects3D.spawn_arrow_volley(fx_root, pos, 9.5)
		sfx.play("bow")
		_apply_splash(pos, 9.5, 105.0, "ally")
		_show_banner("Volée de Flèches déclenchée !", 2.4)
	elif sid == "dragon":
		Effects3D.spawn_dragon_flyby(fx_root, pos)
		sfx.play("fire")
		_apply_splash(pos, 11.5, 150.0, "ally")
		_spawn_fire_zone(pos, 8.8, "ally", 24.0, 6.0)
		world.burn_forest_at(pos, 9.5)
		_show_banner("SOUFFLE DE DRAGON !", 2.8)
	elif sid == "frost":
		Effects3D.spawn_frost_nova(fx_root, pos, 10.5)
		sfx.play("frost")
		for r in regiments:
			if r.alive and r.team == "enemy" and r.position.distance_to(pos) <= 10.8:
				r.frost_timer = 6.5
				r.apply_damage(45.0, 0.0, 1.0)
		_show_banner("TEMPÊTE DE GIVRE ! Ennemis gelés (-50% vitesse) !", 2.6)
	elif sid == "horn":
		Effects3D.spawn_rally_wave(fx_root, pos, 13.0)
		sfx.play("horn")
		for r in regiments:
			if r.alive and r.team == "ally" and r.position.distance_to(pos) <= 13.5:
				r.rally_buff_timer = 8.0
				r.heal_and_revive(90.0)
				Effects3D.spawn_heal_sparkle(fx_root, r.position)
		_show_banner("Cor de Ralliement ! Troupes soignées & boostées !", 2.5)
	_refresh_hud()

# --- HELPERS STATS ---
func _get_selected_allies() -> Array[Regiment3D]:
	var out: Array[Regiment3D] = []
	for r in regiments:
		if r.alive and r.team == "ally" and r.selected:
			out.append(r)
	return out

func _set_selected_stance(st: String) -> void:
	for r in _get_selected_allies():
		r.stance = st
	_refresh_hud()

func _get_gold_per_sec() -> float:
	var rate := 3.0 + _relic_sum("gold_per_sec")
	for b in domain_buildings:
		var def := _get_domain_def(b["type_id"])
		var base_g := float(def.get("gold_per_sec", 0.0))
		if base_g > 0.0:
			var vein_mult := 1.5 if world.is_on_gold_vein(b.get("pos", Vector3.ZERO)) else 1.0
			rate += base_g * vein_mult
	for cp in world.capture_points:
		if cp["owner"] == "ally":
			rate += 1.2
	return rate

func _get_eff_range(r: Regiment3D) -> float:
	var base := float(r.def.get("range", 2.4))
	if r.team == "ally":
		if r.type_id == "archer" and unlocked_passives.has("arc_barbed"):
			base *= 1.18
		if r.type_id == "sniper" and unlocked_passives.has("sni_pierce"):
			base *= 1.15
		if r.type_id == "pikeman" and unlocked_passives.has("pik_longpikes"):
			base *= 1.30
		if r.type_id == "archer" or r.type_id == "sniper":
			base *= (1.0 + _relic_sum("archer_range"))
			if selected_general_id == "archer_gen":
				base *= 1.15
	var elev := world.get_elevation_level(r.position.x, r.position.z)
	if elev > 0:
		base *= (1.0 + elev * 0.30)
	if r.garrison_tower_id != "":
		base *= 1.25
	return base

func _get_eff_damage(r: Regiment3D) -> float:
	var dmg := float(r.def.get("damage", 15.0)) * r.get_vet_dmg_mult()
	var fdef: Dictionary = GameData.FORMATIONS.get(r.formation, GameData.FORMATIONS["standard"])
	dmg *= float(fdef.get("dmg_mult", 1.0))
	if r.stance == "attack":
		dmg *= 1.15
	if r.rally_buff_timer > 0.0:
		dmg *= 1.25
	if r.cohesion_bonus and r.type_id != "archer":
		dmg *= 1.15
	if r.team == "ally":
		dmg *= (1.0 + _relic_sum("all_dmg"))
		if r.type_id == "infantry" and unlocked_passives.has("inf_tempered"):
			dmg *= 1.28
		if r.type_id == "archer" and unlocked_passives.has("arc_barbed"):
			dmg *= 1.25
		if r.type_id == "assassin" and unlocked_passives.has("ass_venom"):
			dmg *= 1.30
		if r.type_id == "sniper" and unlocked_passives.has("sni_pierce"):
			dmg *= 1.28
		if r.type_id == "knight" and unlocked_passives.has("kni_charge"):
			dmg *= 1.30
		if (r.type_id == "mage" and unlocked_passives.has("mag_arcanecore")) or (r.type_id == "grand_archmage" and unlocked_passives.has("gma_nova")):
			dmg *= 1.30
		if r.type_id == "witcher" and unlocked_passives.has("wit_elixirs"):
			dmg *= 1.30
		if r.type_id == "archer" or r.type_id == "sniper":
			dmg *= (1.0 + _relic_sum("archer_dmg"))
		elif r.type_id == "knight":
			dmg *= (1.0 + _relic_sum("knight_dmg"))
		elif r.type_id == "infantry" or r.type_id == "pikeman":
			dmg *= (1.0 + _relic_sum("inf_dmg"))
		elif r.type_id == "mage" or r.type_id == "grand_archmage":
			dmg *= (1.0 + _relic_sum("mage_dmg"))
			if selected_general_id == "mage_gen":
				dmg *= 1.22
	return dmg

func _get_eff_speed(r: Regiment3D) -> float:
	var spd := float(r.def.get("speed", 6.0))
	var fdef: Dictionary = GameData.FORMATIONS.get(r.formation, GameData.FORMATIONS["standard"])
	spd *= float(fdef.get("speed_mult", 1.0))
	if r.frost_timer > 0.0:
		spd *= 0.50
	if r.stance == "retreat":
		spd *= 1.28
	if r.team == "ally":
		if r.type_id == "knight" and unlocked_passives.has("kni_charge"):
			spd *= 1.18
		if r.type_id == "assassin" and unlocked_passives.has("ass_venom"):
			spd *= 1.20
		if r.type_id == "witcher" and unlocked_passives.has("wit_elixirs"):
			spd *= 1.20
	return spd

func _set_selected_formation(form: String) -> void:
	for r in _get_selected_allies():
		r.set_formation(form)
	sfx.play("select")
	_refresh_hud()

func _has_any_passive(type_id: String) -> bool:
	for p in GameData.PASSIVES.get(type_id, []):
		if unlocked_passives.has(p["id"]):
			return true
	return false

func _relic_sum(key: String) -> float:
	var s := 0.0
	for cid in active_relics:
		var c := _get_card_def(cid)
		s += float(c.get("mod", {}).get(key, 0.0))
	return s

func _get_card_def(cid: String) -> Dictionary:
	for c in GameData.ROGUELIKE_CARDS:
		if c["id"] == cid:
			return c
	return {}

func _get_domain_def(bid: String) -> Dictionary:
	for d in GameData.DOMAIN_BUILDINGS:
		if d["id"] == bid:
			return d
	return {}

func _clear_fx() -> void:
	for p in projectiles:
		if is_instance_valid(p["node"]):
			p["node"].queue_free()
	projectiles.clear()
	for f in fire_zones:
		if is_instance_valid(f["node"]):
			f["node"].queue_free()
	fire_zones.clear()

func _show_banner(txt: String, dur: float = 3.0) -> void:
	lbl_banner.text = txt
	lbl_banner.visible = true
	banner_timer = dur

# --- CONSTRUCTION DU HUD MÉDIÉVAL GODOT 4 (DarkAgesUI + Cinzel Decorative) ---
func _build_medieval_theme() -> Theme:
	var th := Theme.new()
	var font_reg: Font = null
	var font_bold: Font = null
	if ResourceLoader.exists("res://assets/fonts/CinzelDecorative-Regular.ttf"):
		font_reg = load("res://assets/fonts/CinzelDecorative-Regular.ttf") as Font
	if ResourceLoader.exists("res://assets/fonts/CinzelDecorative-Bold.ttf"):
		font_bold = load("res://assets/fonts/CinzelDecorative-Bold.ttf") as Font
	if font_reg:
		th.default_font = font_reg
		th.default_font_size = 13
	if font_bold:
		th.set_font("font", "Button", font_bold)
		th.set_font_size("font_size", "Button", 12)

	th.set_color("font_color", "Label", Color(0.95, 0.90, 0.78))
	th.set_color("font_color", "Button", Color(0.96, 0.89, 0.72))
	th.set_color("font_hover_color", "Button", Color(1.0, 0.94, 0.62))
	th.set_color("font_pressed_color", "Button", Color(1.0, 0.96, 0.78))
	th.set_color("font_disabled_color", "Button", Color(0.52, 0.48, 0.44))

	if ResourceLoader.exists("res://assets/ui/darkages/btn_dark.png"):
		var t_norm := load("res://assets/ui/darkages/btn_dark.png") as Texture2D
		if t_norm:
			var sb_n := StyleBoxTexture.new()
			sb_n.texture = t_norm
			sb_n.texture_margin_left = 12.0; sb_n.texture_margin_right = 12.0
			sb_n.texture_margin_top = 5.0; sb_n.texture_margin_bottom = 5.0
			sb_n.content_margin_left = 10.0; sb_n.content_margin_right = 10.0
			sb_n.content_margin_top = 5.0; sb_n.content_margin_bottom = 5.0
			th.set_stylebox("normal", "Button", sb_n)
			var sb_dis := sb_n.duplicate() as StyleBoxTexture
			sb_dis.modulate_color = Color(0.55, 0.55, 0.55, 0.75)
			th.set_stylebox("disabled", "Button", sb_dis)
	if ResourceLoader.exists("res://assets/ui/darkages/btn_dark_hover.png"):
		var t_hov := load("res://assets/ui/darkages/btn_dark_hover.png") as Texture2D
		if t_hov:
			var sb_h := StyleBoxTexture.new()
			sb_h.texture = t_hov
			sb_h.texture_margin_left = 12.0; sb_h.texture_margin_right = 12.0
			sb_h.texture_margin_top = 5.0; sb_h.texture_margin_bottom = 5.0
			sb_h.content_margin_left = 10.0; sb_h.content_margin_right = 10.0
			sb_h.content_margin_top = 5.0; sb_h.content_margin_bottom = 5.0
			th.set_stylebox("hover", "Button", sb_h)
	if ResourceLoader.exists("res://assets/ui/darkages/btn_royal_gold.png"):
		var t_prs := load("res://assets/ui/darkages/btn_royal_gold.png") as Texture2D
		if t_prs:
			var sb_p := StyleBoxTexture.new()
			sb_p.texture = t_prs
			sb_p.texture_margin_left = 14.0; sb_p.texture_margin_right = 14.0
			sb_p.texture_margin_top = 8.0; sb_p.texture_margin_bottom = 6.0
			sb_p.content_margin_left = 10.0; sb_p.content_margin_right = 10.0
			sb_p.content_margin_top = 5.0; sb_p.content_margin_bottom = 5.0
			th.set_stylebox("pressed", "Button", sb_p)
			th.set_stylebox("focus", "Button", sb_p)
	return th

func _make_wood_panel(style_kind: String = "dark_gold") -> PanelContainer:
	var p := PanelContainer.new()
	var tex_path := "res://assets/ui/darkages/panel_dark_gold.png"
	var m := 20.0
	var pad_h := 14.0
	var pad_v := 10.0
	var mod := Color(1.0, 1.0, 1.0, 0.96)
	if style_kind == "royal":
		tex_path = "res://assets/ui/darkages/btn_royal_gold.png"
		m = 14.0
		pad_v = 8.0
	elif style_kind == "crest":
		tex_path = "res://assets/ui/darkages/portrait_crest.png"
		m = 9.0
		pad_h = 8.0
		pad_v = 10.0
	elif style_kind == "parchment":
		tex_path = "res://assets/ui/darkages/panel_parchment.png"
		m = 16.0
	if ResourceLoader.exists(tex_path):
		var tex := load(tex_path) as Texture2D
		if tex:
			var sbt := StyleBoxTexture.new()
			sbt.texture = tex
			sbt.texture_margin_left = m
			sbt.texture_margin_right = m
			sbt.texture_margin_top = m
			sbt.texture_margin_bottom = m
			sbt.content_margin_left = pad_h
			sbt.content_margin_right = pad_h
			sbt.content_margin_top = pad_v
			sbt.content_margin_bottom = pad_v
			sbt.modulate_color = mod
			p.add_theme_stylebox_override("panel", sbt)
			return p
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.14, 0.10, 0.07, 0.94)
	sb.border_color = Color(0.76, 0.58, 0.25)
	sb.set_border_width_all(3)
	sb.set_corner_radius_all(6)
	sb.set_content_margin_all(10)
	p.add_theme_stylebox_override("panel", sb)
	return p

func _build_ui() -> void:
	var canvas_layer := CanvasLayer.new()
	add_child(canvas_layer)

	overlay_2d = Overlay2D.new()
	overlay_2d.main_ref = self
	canvas_layer.add_child(overlay_2d)

	var canvas := Control.new()
	canvas.set_anchors_preset(Control.PRESET_FULL_RECT)
	canvas.mouse_filter = Control.MOUSE_FILTER_IGNORE
	canvas.theme = _build_medieval_theme()
	canvas_layer.add_child(canvas)

	# 1. Barre supérieure épurée
	var top_bar := _make_wood_panel()
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_bottom = 58
	canvas.add_child(top_bar)

	var top_hb := HBoxContainer.new()
	top_hb.add_theme_constant_override("separation", 14)
	top_bar.add_child(top_hb)

	if ResourceLoader.exists("res://assets/ui/gem_gold.png"):
		var gem_tex := load("res://assets/ui/gem_gold.png") as Texture2D
		if gem_tex:
			var crest := TextureRect.new()
			crest.texture = gem_tex
			crest.custom_minimum_size = Vector2(28, 28)
			crest.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
			crest.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
			top_hb.add_child(crest)

	lbl_round = Label.new()
	lbl_round.add_theme_font_size_override("font_size", 16)
	lbl_round.add_theme_color_override("font_color", Color(0.98, 0.86, 0.48))
	top_hb.add_child(lbl_round)

	btn_cmd_tab = Button.new()
	btn_cmd_tab.text = "Commandant"
	btn_cmd_tab.pressed.connect(func(): _set_role("commander"))
	top_hb.add_child(btn_cmd_tab)

	btn_stw_tab = Button.new()
	btn_stw_tab.text = "Intendant (Domaine)"
	btn_stw_tab.pressed.connect(func(): _set_role("steward"))
	top_hb.add_child(btn_stw_tab)

	var gold_vb := VBoxContainer.new()
	lbl_gold = Label.new()
	lbl_gold.add_theme_color_override("font_color", Color(1.0, 0.85, 0.30))
	lbl_gold_rate = Label.new()
	lbl_gold_rate.add_theme_font_size_override("font_size", 11)
	gold_vb.add_child(lbl_gold)
	gold_vb.add_child(lbl_gold_rate)
	top_hb.add_child(gold_vb)

	lbl_units = Label.new()
	lbl_units.add_theme_color_override("font_color", Color(0.45, 0.78, 1.0))
	top_hb.add_child(lbl_units)

	lbl_ambiance = Label.new()
	top_hb.add_child(lbl_ambiance)

	# Pastilles rapides de Groupes de Contrôle (Ctrl+1..4 pour assigner, F1..F4 ou clic pour rappeler)
	for gidx in [1, 2, 3, 4]:
		var gb := Button.new()
		gb.text = "G%d" % gidx
		gb.tooltip_text = "Groupe %d (Ctrl+%d pour assigner, F%d ou clic pour sélectionner)" % [gidx, gidx, gidx]
		var gid_c: int = gidx
		gb.pressed.connect(func(): _select_control_group(gid_c))
		top_hb.add_child(gb)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hb.add_child(spacer)

	lbl_net_badge = Label.new()
	lbl_net_badge.text = "Solo"
	lbl_net_badge.add_theme_color_override("font_color", Color(0.65, 0.88, 0.72))
	top_hb.add_child(lbl_net_badge)

	var btn_multi := Button.new()
	btn_multi.text = "Multijoueur"
	btn_multi.pressed.connect(func(): lobby_overlay.visible = not lobby_overlay.visible)
	top_hb.add_child(btn_multi)

	btn_speed = Button.new()
	btn_speed.text = "0.7× Tactique"
	btn_speed.tooltip_text = "Changer la vitesse du combat (0.5× / 0.7× / 1.0× / 1.5×)"
	btn_speed.pressed.connect(func():
		if game_speed < 0.6:
			game_speed = 0.72
			btn_speed.text = "0.7× Tactique"
		elif game_speed < 0.9:
			game_speed = 1.0
			btn_speed.text = "1.0× Normal"
		elif game_speed < 1.3:
			game_speed = 1.5
			btn_speed.text = "1.5× Rapide"
		else:
			game_speed = 0.5
			btn_speed.text = "0.5× Ralenti"
	)
	top_hb.add_child(btn_speed)

	btn_sound_toggle = Button.new()
	btn_sound_toggle.text = "Son : ON"
	btn_sound_toggle.pressed.connect(func():
		sfx.muted = not sfx.muted
		btn_sound_toggle.text = "Son : OFF" if sfx.muted else "Son : ON"
	)
	top_hb.add_child(btn_sound_toggle)

	var btn_gear := Button.new()
	btn_gear.text = "Paramètres"
	btn_gear.pressed.connect(func(): settings_menu.visible = not settings_menu.visible)
	top_hb.add_child(btn_gear)

	# Menu déroulant Paramètres
	settings_menu = _make_wood_panel()
	settings_menu.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	settings_menu.offset_left = -210
	settings_menu.offset_top = 64
	settings_menu.offset_right = -12
	settings_menu.offset_bottom = 170
	settings_menu.visible = false
	canvas.add_child(settings_menu)

	var sm_vb := VBoxContainer.new()
	settings_menu.add_child(sm_vb)
	var b_pause := Button.new()
	b_pause.text = "Pause / Reprendre [Espace]"
	b_pause.pressed.connect(func():
		paused = not paused
		settings_menu.visible = false
	)
	sm_vb.add_child(b_pause)
	var b_reset := Button.new()
	b_reset.text = "Recommencer la partie"
	b_reset.pressed.connect(func():
		settings_menu.visible = false
		_start_new_game()
	)
	sm_vb.add_child(b_reset)

	# 2. Barre de Phase de Déploiement (30s) + Rapport d'Éclaireur par couloir
	deploy_bar = _make_wood_panel("royal")
	deploy_bar.set_anchors_preset(Control.PRESET_CENTER_TOP)
	deploy_bar.offset_left = -380
	deploy_bar.offset_right = 380
	deploy_bar.offset_top = 64
	deploy_bar.offset_bottom = 136
	canvas.add_child(deploy_bar)
	var db_vb := VBoxContainer.new()
	db_vb.alignment = BoxContainer.ALIGNMENT_CENTER
	deploy_bar.add_child(db_vb)
	var db_hb := HBoxContainer.new()
	db_hb.alignment = BoxContainer.ALIGNMENT_CENTER
	db_vb.add_child(db_hb)
	lbl_deploy = Label.new()
	lbl_deploy.add_theme_color_override("font_color", Color(1.0, 0.9, 0.55))
	db_hb.add_child(lbl_deploy)
	var btn_go := Button.new()
	btn_go.text = "Lancer la bataille"
	btn_go.pressed.connect(_launch_combat)
	db_hb.add_child(btn_go)
	lbl_scout_intel = Label.new()
	lbl_scout_intel.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_scout_intel.add_theme_font_size_override("font_size", 11)
	lbl_scout_intel.add_theme_color_override("font_color", Color(0.82, 0.94, 1.0))
	db_vb.add_child(lbl_scout_intel)

	# 3. Bannière d'annonces
	lbl_banner = Label.new()
	lbl_banner.set_anchors_preset(Control.PRESET_CENTER_TOP)
	lbl_banner.offset_left = -340
	lbl_banner.offset_right = 340
	lbl_banner.offset_top = 122
	lbl_banner.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_banner.add_theme_color_override("font_color", Color(1.0, 0.92, 0.55))
	lbl_banner.add_theme_font_size_override("font_size", 16)
	canvas.add_child(lbl_banner)

	# 4. Bloc Commandant style BROKEN ARROW MÉDIÉVAL (3 colonnes transparentes + Portrait 3D live + Grille 3×3)
	dock_commander = PanelContainer.new()
	var ba_sb := StyleBoxFlat.new()
	ba_sb.bg_color = Color(0.07, 0.06, 0.05, 0.84)
	ba_sb.border_color = Color(0.78, 0.62, 0.28, 0.92)
	ba_sb.border_width_top = 2
	ba_sb.border_width_left = 1
	ba_sb.border_width_right = 1
	ba_sb.border_width_bottom = 1
	ba_sb.set_corner_radius_all(4)
	ba_sb.set_content_margin_all(10)
	dock_commander.add_theme_stylebox_override("panel", ba_sb)
	dock_commander.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	dock_commander.offset_left = -690
	dock_commander.offset_top = -222
	dock_commander.offset_right = -12
	dock_commander.offset_bottom = -12
	canvas.add_child(dock_commander)

	var cmd_hb := HBoxContainer.new()
	cmd_hb.add_theme_constant_override("separation", 10)
	dock_commander.add_child(cmd_hb)

	# --- COLONNE 1 (GAUCHE) : ARMEMENT, STATS & PASSIFS ---
	var col_left := VBoxContainer.new()
	col_left.custom_minimum_size = Vector2(215, 0)
	col_left.add_theme_constant_override("separation", 5)
	cmd_hb.add_child(col_left)

	var arm_hdr := Label.new()
	arm_hdr.text = "ARMEMENT & PASSIFS"
	arm_hdr.add_theme_font_size_override("font_size", 11)
	arm_hdr.add_theme_color_override("font_color", Color(0.86, 0.74, 0.42))
	col_left.add_child(arm_hdr)

	lbl_sel_stats = Label.new()
	lbl_sel_stats.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl_sel_stats.add_theme_font_size_override("font_size", 11)
	lbl_sel_stats.add_theme_color_override("font_color", Color(0.92, 0.90, 0.84))
	col_left.add_child(lbl_sel_stats)

	passives_box = VBoxContainer.new()
	passives_box.add_theme_constant_override("separation", 4)
	passives_box.size_flags_vertical = Control.SIZE_EXPAND_FILL
	col_left.add_child(passives_box)

	var div1 := ColorRect.new()
	div1.color = Color(0.75, 0.60, 0.28, 0.55)
	div1.custom_minimum_size = Vector2(1, 0)
	cmd_hb.add_child(div1)

	# --- COLONNE 2 (CENTRE) : JAUGE PV/MORAL + PORTRAIT 3D LIVE + NOM & EFFECTIF ---
	var col_mid := VBoxContainer.new()
	col_mid.custom_minimum_size = Vector2(195, 0)
	col_mid.alignment = BoxContainer.ALIGNMENT_CENTER
	col_mid.add_theme_constant_override("separation", 4)
	cmd_hb.add_child(col_mid)

	var bar_hb := HBoxContainer.new()
	bar_hb.add_theme_constant_override("separation", 6)
	col_mid.add_child(bar_hb)

	portrait_hp_bar = ProgressBar.new()
	portrait_hp_bar.custom_minimum_size = Vector2(96, 10)
	portrait_hp_bar.show_percentage = false
	portrait_hp_bar.value = 100.0
	var hp_bg := StyleBoxFlat.new()
	hp_bg.bg_color = Color(0.15, 0.14, 0.12, 0.9)
	var hp_fill := StyleBoxFlat.new()
	hp_fill.bg_color = Color(0.26, 0.86, 0.42)
	portrait_hp_bar.add_theme_stylebox_override("background", hp_bg)
	portrait_hp_bar.add_theme_stylebox_override("fill", hp_fill)
	bar_hb.add_child(portrait_hp_bar)

	portrait_hp_lbl = Label.new()
	portrait_hp_lbl.text = "—"
	portrait_hp_lbl.add_theme_font_size_override("font_size", 10)
	portrait_hp_lbl.add_theme_color_override("font_color", Color(0.85, 0.95, 0.82))
	bar_hb.add_child(portrait_hp_lbl)

	# Portrait 3D temps réel dans un SubViewport isolé (comme Broken Arrow !)
	var vp_box := SubViewportContainer.new()
	vp_box.custom_minimum_size = Vector2(150, 126)
	vp_box.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	vp_box.stretch = true
	col_mid.add_child(vp_box)

	var sub_vp := SubViewport.new()
	sub_vp.own_world_3d = true
	sub_vp.transparent_bg = true
	sub_vp.size = Vector2i(150, 126)
	sub_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp_box.add_child(sub_vp)

	var p_cam := Camera3D.new()
	p_cam.fov = 36.0
	sub_vp.add_child(p_cam)
	p_cam.look_at_from_position(Vector3(0.0, 1.35, 3.1), Vector3(0.0, 0.95, 0.0), Vector3.UP)

	var p_light := DirectionalLight3D.new()
	p_light.rotation_degrees = Vector3(-35.0, 35.0, 0.0)
	p_light.light_energy = 1.65
	p_light.light_color = Color(1.0, 0.95, 0.86)
	sub_vp.add_child(p_light)

	var p_rim := DirectionalLight3D.new()
	p_rim.rotation_degrees = Vector3(-15.0, -140.0, 0.0)
	p_rim.light_energy = 0.75
	p_rim.light_color = Color(0.55, 0.78, 1.0)
	sub_vp.add_child(p_rim)

	portrait_pivot = Node3D.new()
	sub_vp.add_child(portrait_pivot)

	lbl_sel_name = Label.new()
	lbl_sel_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_sel_name.add_theme_font_size_override("font_size", 13)
	lbl_sel_name.add_theme_color_override("font_color", Color(1.0, 0.90, 0.52))
	col_mid.add_child(lbl_sel_name)

	portrait_badge = Label.new()
	portrait_badge.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	portrait_badge.add_theme_font_size_override("font_size", 10)
	portrait_badge.add_theme_color_override("font_color", Color(0.75, 0.85, 0.95))
	col_mid.add_child(portrait_badge)

	var div2 := ColorRect.new()
	div2.color = Color(0.75, 0.60, 0.28, 0.55)
	div2.custom_minimum_size = Vector2(1, 0)
	cmd_hb.add_child(div2)

	# --- COLONNE 3 (DROITE) : GRILLE 3×3 D'ACTIONS TACTIQUES (FAÇON BROKEN ARROW) ---
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 6)
	grid.add_theme_constant_override("v_separation", 6)
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	grid.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	cmd_hb.add_child(grid)

	# Ligne 1 : Attaque | Stop | Cessez-le-feu (Embuscade)
	var b_atk := Button.new()
	b_atk.text = "⚔ Attaque"
	b_atk.tooltip_text = "Posture Attaque [1] : +15% Dégâts, poursuit l'ennemi"
	b_atk.custom_minimum_size = Vector2(74, 48)
	b_atk.pressed.connect(func(): _set_selected_stance("attack"))
	grid.add_child(b_atk)
	stance_btns["attack"] = b_atk

	btn_stop_unit = Button.new()
	btn_stop_unit.text = "✋ Stop"
	btn_stop_unit.tooltip_text = "Arrêter immédiatement les régiments sélectionnés"
	btn_stop_unit.custom_minimum_size = Vector2(74, 48)
	btn_stop_unit.pressed.connect(func():
		for r in _get_selected_allies():
			r.waypoints.clear()
			r.target_reg = null
			r.pending_garrison_tower_id = ""
		sfx.play("select")
	)
	grid.add_child(btn_stop_unit)

	btn_hold_fire = Button.new()
	btn_hold_fire.text = "🎯 Feu ON"
	btn_hold_fire.tooltip_text = "Cessez-le-feu : empêche de tirer pour rester FURTIF en embuscade !"
	btn_hold_fire.custom_minimum_size = Vector2(74, 48)
	btn_hold_fire.pressed.connect(func():
		var sel := _get_selected_allies()
		if sel.is_empty():
			return
		var next_hf := not sel[0].hold_fire
		for r in sel:
			r.hold_fire = next_hf
		sfx.play("select")
		_refresh_hud()
	)
	grid.add_child(btn_hold_fire)

	# Ligne 2 : Défense | Repli | Sortir Garnison
	var b_def := Button.new()
	b_def.text = "🛡 Défense"
	b_def.tooltip_text = "Posture Défense [2] : +30% Armure, tient sa position"
	b_def.custom_minimum_size = Vector2(74, 48)
	b_def.pressed.connect(func(): _set_selected_stance("defend"))
	grid.add_child(b_def)
	stance_btns["defend"] = b_def

	var b_ret := Button.new()
	b_ret.text = "🏃 Repli"
	b_ret.tooltip_text = "Posture Repli [3] : +28% Vitesse, rompt le combat"
	b_ret.custom_minimum_size = Vector2(74, 48)
	b_ret.pressed.connect(func(): _set_selected_stance("retreat"))
	grid.add_child(b_ret)
	stance_btns["retreat"] = b_ret

	btn_exit_garrison = Button.new()
	btn_exit_garrison.text = "🏰 Sortir"
	btn_exit_garrison.tooltip_text = "Faire sortir le régiment de la tour de garnison"
	btn_exit_garrison.custom_minimum_size = Vector2(74, 48)
	btn_exit_garrison.disabled = true
	btn_exit_garrison.pressed.connect(func():
		for r in _get_selected_allies():
			r.exit_garrison(world)
		_refresh_hud()
	)
	grid.add_child(btn_exit_garrison)

	# Ligne 3 : Formations (Mur Boucliers | Coin Charge | Éparpillée)
	for fpair in [
		["shieldwall", "▬ Bouclier", "Mur de Boucliers : +24% Armure, immunisé flancs, plus lent"],
		["wedge", "▲ Coin", "Coin de Charge : +22% Vitesse & +25% Dégâts, idéal flancs"],
		["loose", "⁘ Épars", "Formation Éparpillée : -55% dégâts de zone (Mages/Trébuchets)"],
	]:
		var fb := Button.new()
		fb.text = fpair[1]
		fb.tooltip_text = fpair[2]
		fb.custom_minimum_size = Vector2(74, 48)
		var fid: String = fpair[0]
		fb.pressed.connect(func():
			var sel := _get_selected_allies()
			if not sel.is_empty() and sel[0].formation == fid:
				_set_selected_formation("standard")
			else:
				_set_selected_formation(fid)
		)
		grid.add_child(fb)
		formation_btns[fid] = fb

	# 5. Panneau Intendant (Domaine + Pause/Reprise AoE + Soutiens 2m30)
	dock_steward = _make_wood_panel()
	dock_steward.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	dock_steward.offset_left = 12
	dock_steward.offset_right = -12
	dock_steward.offset_top = -210
	dock_steward.offset_bottom = -12
	dock_steward.visible = false
	canvas.add_child(dock_steward)

	var stw_hb := HBoxContainer.new()
	stw_hb.add_theme_constant_override("separation", 14)
	dock_steward.add_child(stw_hb)

	var left_vb := VBoxContainer.new()
	left_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stw_hb.add_child(left_vb)

	var title_build := Label.new()
	title_build.text = "DOMAINE — Construire (Recrutement démarre en PAUSE)"
	title_build.add_theme_color_override("font_color", Color(1.0, 0.86, 0.45))
	left_vb.add_child(title_build)

	steward_build_btns = HBoxContainer.new()
	left_vb.add_child(steward_build_btns)
	_rebuild_steward_build_buttons()

	var prod_hdr := HBoxContainer.new()
	left_vb.add_child(prod_hdr)
	btn_toggle_all_prod = Button.new()
	btn_toggle_all_prod.text = "Lancer tout le recrutement"
	btn_toggle_all_prod.pressed.connect(_toggle_all_production)
	prod_hdr.add_child(btn_toggle_all_prod)

	btn_supply_cart = Button.new()
	btn_supply_cart.text = "Chariot Ravitaillement (55 Or)"
	btn_supply_cart.pressed.connect(_send_supply_cart)
	prod_hdr.add_child(btn_supply_cart)

	btn_domaine_toggle = Button.new()
	btn_domaine_toggle.text = "Observer le Front"
	btn_domaine_toggle.pressed.connect(func():
		var next_z := "front" if rts_cam.view_zone == "domaine" else "domaine"
		rts_cam.set_zone(next_z)
		_refresh_hud()
	)
	prod_hdr.add_child(btn_domaine_toggle)

	fusion_box = HBoxContainer.new()
	left_vb.add_child(fusion_box)
	for fus in GameData.FUSIONS:
		var fb := Button.new()
		fb.text = "Fusion : %s" % fus["name"]
		fb.tooltip_text = fus["label"]
		var fid: String = fus["id"]
		fb.pressed.connect(func(): _perform_fusion(fid))
		fusion_box.add_child(fb)

	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left_vb.add_child(scroll)
	steward_bld_list = VBoxContainer.new()
	scroll.add_child(steward_bld_list)

	var right_vb := VBoxContainer.new()
	right_vb.custom_minimum_size = Vector2(260, 0)
	stw_hb.add_child(right_vb)
	var sup_title := Label.new()
	sup_title.text = "SOUTIENS (Recharge 2m30)"
	sup_title.add_theme_color_override("font_color", Color(0.82, 0.68, 1.0))
	right_vb.add_child(sup_title)
	for sp in [["volley", "Volée de Flèches"], ["dragon", "Souffle de Dragon"], ["frost", "Tempête de Givre"], ["horn", "Cor de Ralliement"]]:
		var sbtn := Button.new()
		sbtn.text = sp[1]
		var sid: String = sp[0]
		sbtn.pressed.connect(func():
			pending_support = sid
			_show_banner("Cliquez gauche sur la carte 3D pour lancer : %s" % sp[1], 3.0)
		)
		right_vb.add_child(sbtn)
		support_btns[sid] = sbtn

	# 6. Overlay Draft Roguelike PvE Infini
	draft_overlay = ColorRect.new()
	draft_overlay.color = Color(0.04, 0.03, 0.02, 0.84)
	draft_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	draft_overlay.visible = false
	canvas.add_child(draft_overlay)

	var center := CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	draft_overlay.add_child(center)
	var dcard := _make_wood_panel()
	center.add_child(dcard)
	var dvb := VBoxContainer.new()
	dvb.add_theme_constant_override("separation", 14)
	dcard.add_child(dvb)
	lbl_draft_title = Label.new()
	lbl_draft_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_draft_title.add_theme_font_size_override("font_size", 20)
	lbl_draft_title.add_theme_color_override("font_color", Color(1.0, 0.88, 0.48))
	dvb.add_child(lbl_draft_title)
	draft_cards_box = HBoxContainer.new()
	draft_cards_box.add_theme_constant_override("separation", 12)
	dvb.add_child(draft_cards_box)
	btn_next_round = Button.new()
	btn_next_round.text = "Lancer la manche suivante ->"
	btn_next_round.pressed.connect(func(): _begin_round(round_num + 1))
	dvb.add_child(btn_next_round)

	# 7. Lobby Multijoueur Natif (ENetMultiplayerPeer — Héberger J1 / Rejoindre J2)
	lobby_overlay = ColorRect.new()
	lobby_overlay.color = Color(0.04, 0.03, 0.02, 0.86)
	lobby_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	lobby_overlay.visible = false
	canvas.add_child(lobby_overlay)

	var lcenter := CenterContainer.new()
	lcenter.set_anchors_preset(Control.PRESET_FULL_RECT)
	lobby_overlay.add_child(lcenter)
	var lcard := _make_wood_panel()
	lcard.custom_minimum_size = Vector2(460, 260)
	lcenter.add_child(lcard)
	var lvb := VBoxContainer.new()
	lvb.add_theme_constant_override("separation", 10)
	lcard.add_child(lvb)

	var ltitle := Label.new()
	ltitle.text = "MULTIJOUEUR NATIF COOP (ENet — Port 7777)"
	ltitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	ltitle.add_theme_font_size_override("font_size", 17)
	ltitle.add_theme_color_override("font_color", Color(1.0, 0.86, 0.45))
	lvb.add_child(ltitle)

	var linfo := Label.new()
	linfo.text = "Joueur 1 (Hôte) = Commandant | Joueur 2 (Invité) = Intendant"
	linfo.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lvb.add_child(linfo)

	var b_host := Button.new()
	b_host.text = "Héberger une partie (Joueur 1)"
	b_host.pressed.connect(func():
		net.host_game(NetManager.DEFAULT_PORT)
		_set_role("commander")
	)
	lvb.add_child(b_host)

	var join_hb := HBoxContainer.new()
	lvb.add_child(join_hb)
	ip_input = LineEdit.new()
	ip_input.placeholder_text = "IP de l'hôte (ex: 127.0.0.1 ou 192.168.1.x)"
	ip_input.text = "127.0.0.1"
	ip_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	join_hb.add_child(ip_input)
	var b_join := Button.new()
	b_join.text = "Rejoindre (Joueur 2)"
	b_join.pressed.connect(func():
		net.join_game(ip_input.text, NetManager.DEFAULT_PORT)
		_set_role("steward")
	)
	join_hb.add_child(b_join)

	lbl_lobby_status = Label.new()
	lbl_lobby_status.text = "Statut : Mode Solo"
	lbl_lobby_status.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl_lobby_status.add_theme_color_override("font_color", Color(0.75, 0.92, 0.78))
	lvb.add_child(lbl_lobby_status)

	var foot_hb := HBoxContainer.new()
	foot_hb.alignment = BoxContainer.ALIGNMENT_CENTER
	lvb.add_child(foot_hb)
	var b_solo := Button.new()
	b_solo.text = "Revenir en Solo"
	b_solo.pressed.connect(func():
		net.disconnect_net()
		lobby_overlay.visible = false
	)
	foot_hb.add_child(b_solo)
	var b_close := Button.new()
	b_close.text = "Fermer"
	b_close.pressed.connect(func(): lobby_overlay.visible = false)
	foot_hb.add_child(b_close)

	# 8. Écran de Sélection du Général (en début de partie)
	general_overlay = ColorRect.new()
	general_overlay.color = Color(0.03, 0.02, 0.02, 0.88)
	general_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	general_overlay.visible = false
	canvas.add_child(general_overlay)

	var gcenter := CenterContainer.new()
	gcenter.set_anchors_preset(Control.PRESET_FULL_RECT)
	general_overlay.add_child(gcenter)
	var gpanel := _make_wood_panel()
	gcenter.add_child(gpanel)
	var gvb := VBoxContainer.new()
	gvb.add_theme_constant_override("separation", 14)
	gpanel.add_child(gvb)

	var gtitle := Label.new()
	gtitle.text = "CHOISISSEZ VOTRE GÉNÉRAL DE CAMPAGNE"
	gtitle.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	gtitle.add_theme_font_size_override("font_size", 20)
	gtitle.add_theme_color_override("font_color", Color(1.0, 0.88, 0.45))
	gvb.add_child(gtitle)

	var gsub := Label.new()
	gsub.text = "Votre Général détermine vos troupes de départ, les bâtiments du Domaine et vos bonus tactiques."
	gsub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	gvb.add_child(gsub)

	var gcards := HBoxContainer.new()
	gcards.add_theme_constant_override("separation", 14)
	gvb.add_child(gcards)
	for gid in ["archer_gen", "knight_gen", "mage_gen"]:
		var gd: Dictionary = GameData.GENERALS[gid]
		var gc := _make_wood_panel()
		gc.custom_minimum_size = Vector2(275, 250)
		var cvb := VBoxContainer.new()
		cvb.add_theme_constant_override("separation", 8)
		gc.add_child(cvb)

		var gn := Label.new()
		gn.text = "%s\n%s" % [gd["name"], gd["title"]]
		gn.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		gn.add_theme_font_size_override("font_size", 15)
		gn.add_theme_color_override("font_color", gd["color"])
		cvb.add_child(gn)

		var gdesc := Label.new()
		gdesc.text = gd["perks"]
		gdesc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		gdesc.add_theme_font_size_override("font_size", 12)
		gdesc.size_flags_vertical = Control.SIZE_EXPAND_FILL
		cvb.add_child(gdesc)

		var gbtn := Button.new()
		gbtn.text = "Choisir %s" % gd["name"]
		var chosen_id: String = gid
		gbtn.pressed.connect(func(): _select_general(chosen_id))
		cvb.add_child(gbtn)
		gcards.add_child(gc)

func _rebuild_steward_build_buttons() -> void:
	if steward_build_btns == null:
		return
	for ch in steward_build_btns.get_children():
		ch.queue_free()
	var gdef: Dictionary = GameData.GENERALS.get(selected_general_id, GameData.GENERALS["knight_gen"])
	var allowed: Array = gdef.get("allowed_buildings", [])
	for bdef in GameData.DOMAIN_BUILDINGS:
		if not allowed.has(bdef["id"]):
			continue
		var bb := Button.new()
		bb.text = "%s (%d Or)" % [bdef["name"], bdef["cost"]]
		bb.tooltip_text = bdef["desc"]
		var bid: String = bdef["id"]
		bb.pressed.connect(func(): _buy_domain_building(bid))
		steward_build_btns.add_child(bb)

func _on_net_status_changed(msg: String, is_online: bool, is_host: bool) -> void:
	if lbl_lobby_status:
		lbl_lobby_status.text = msg
	if lbl_net_badge:
		lbl_net_badge.text = ("Hôte J1" if is_host else "Invité J2") if is_online else "Solo"
	_show_banner(msg, 3.0)

func _maybe_broadcast_net_state(delta: float) -> void:
	if not net.is_online or not net.is_host or multiplayer.get_peers().is_empty():
		return
	net_sync_timer += delta
	if net_sync_timer < 0.15:
		return
	net_sync_timer = 0.0
	var reg_data: Array = []
	for r in regiments:
		if r.alive:
			var st := r.get_stats()
			reg_data.append([r.reg_id, r.type_id, r.position.x, r.position.z, st["hp"], st["max_hp"]])
	rpc("rpc_sync_state", round_num, phase, deploy_timer, gold, round_units_created, round_unit_cap, support_cds, domain_buildings, reg_data)

@rpc("authority", "call_remote", "unreliable")
func rpc_sync_state(rnum: int, ph: String, dt: float, g: float, uc: int, um: int, cds: Dictionary, blds: Array, reg_data: Array) -> void:
	round_num = rnum
	phase = ph
	deploy_timer = dt
	gold = g
	round_units_created = uc
	round_unit_cap = um
	support_cds = cds
	domain_buildings = blds
	var seen_ids := {}
	for rd in reg_data:
		var rid: int = rd[0]
		seen_ids[rid] = true
		var found: Regiment3D = null
		for r in regiments:
			if r.reg_id == rid:
				found = r
				break
		if found == null:
			found = _spawn_regiment(rd[1], Vector3(rd[2], 0, rd[3]), "defend")
			found.reg_id = rid
		found.position = Vector3(rd[2], world.get_height_at(rd[2], rd[3]), rd[3])
		found.alive = true
		found.visible = true
	for r in regiments:
		if not seen_ids.has(r.reg_id):
			r.alive = false
			r.visible = false

@rpc("any_peer", "call_local", "reliable")
func rpc_place_domain_building(bid: String, pos: Vector3) -> void:
	if net.is_online and not net.is_host:
		return
	_place_domain_building_local(bid, pos)

@rpc("any_peer", "call_local", "reliable")
func rpc_toggle_all_prod() -> void:
	if net.is_online and not net.is_host:
		return
	_toggle_all_production_local()

func _set_role(r: String) -> void:
	active_role = r
	pending_build_type = ""
	if build_preview_mesh:
		build_preview_mesh.visible = false
	dock_commander.visible = r == "commander"
	dock_steward.visible = r == "steward"
	if rts_cam:
		rts_cam.set_zone("domaine" if r == "steward" else "front")
	_refresh_hud()

func _buy_domain_building(bid: String) -> void:
	var def := _get_domain_def(bid)
	if def.is_empty():
		return
	if gold < float(def["cost"]):
		_show_banner("Or insuffisant (%d Or requis) !" % int(def["cost"]), 2.2)
		return
	pending_build_type = bid
	if rts_cam.view_zone != "domaine":
		rts_cam.set_zone("domaine")
	_show_banner("Cliquez gauche sur le plateau du Domaine pour bâtir : %s (Clic droit = annuler)" % def["name"], 3.5)
	_refresh_hud()

func _place_domain_building_at(bid: String, pos: Vector3) -> void:
	if net.is_online and not net.is_host:
		rpc_id(1, "rpc_place_domain_building", bid, pos)
		pending_build_type = ""
		if build_preview_mesh:
			build_preview_mesh.visible = false
		return
	_place_domain_building_local(bid, pos)

func _place_domain_building_local(bid: String, pos: Vector3) -> void:
	var def := _get_domain_def(bid)
	if def.is_empty() or gold < float(def["cost"]):
		return
	if not _can_place_domain_building(pos):
		_show_banner("Emplacement invalide : choisissez un terrain libre du Domaine !", 2.0)
		return
	gold -= float(def["cost"])
	var mesh_node := world.spawn_domain_building_mesh(bid, pos)
	domain_buildings.append({
		"id": next_bld_id,
		"type_id": bid,
		"pos": Vector3(pos.x, 0.0, pos.z),
		"node": mesh_node,
		"progress": 0.0,
		"paused": def["produces"] != "", # Démarre en PAUSE façon Age of Empires !
	})
	next_bld_id += 1
	pending_build_type = ""
	if build_preview_mesh:
		build_preview_mesh.visible = false
	sfx.play("order")
	var bonus_txt := " (Filon d'Or ×1.5 !)" if (bid == "mine" and world.is_on_gold_vein(pos)) else ""
	var hint := " (Cliquez dessus ou sur Lancer pour recruter)" if def["produces"] != "" else bonus_txt
	_show_banner("%s bâti sur le Domaine !%s" % [def["name"], hint], 2.8)
	_refresh_hud()

func _toggle_all_production() -> void:
	if net.is_online and not net.is_host:
		rpc_id(1, "rpc_toggle_all_prod")
		return
	_toggle_all_production_local()

func _toggle_all_production_local() -> void:
	var any_active := false
	for b in domain_buildings:
		var def := _get_domain_def(b["type_id"])
		if def["produces"] != "" and not b["paused"]:
			any_active = true
			break
	for b in domain_buildings:
		var def := _get_domain_def(b["type_id"])
		if def["produces"] != "":
			b["paused"] = any_active
	sfx.play("order")
	_refresh_hud()

func _update_portrait_3d(type_id: String) -> void:
	if portrait_pivot == null or type_id == portrait_model_type:
		return
	portrait_model_type = type_id
	for ch in portrait_pivot.get_children():
		ch.queue_free()
	if type_id == "" or not GameData.UNITS.has(type_id):
		return
	var udef: Dictionary = GameData.UNITS[type_id]
	var mpath: String = udef.get("model", "")
	if mpath == "" or not ResourceLoader.exists(mpath):
		return
	var packed := load(mpath) as PackedScene
	if packed == null:
		return
	var inst := packed.instantiate() as Node3D
	if inst:
		inst.scale = Vector3.ONE * 0.92
		portrait_pivot.add_child(inst)

func _refresh_hud() -> void:
	var gname: String = GameData.GENERALS.get(selected_general_id, {}).get("name", "Valdoria")
	lbl_round.text = "%s  |  Manche %d ∞ (Record : %d)" % [gname, round_num, best_round]
	lbl_gold.text = "Or : %d" % int(gold)
	var eff_cap := _get_effective_gold_cap()
	if round_gold_earned >= eff_cap:
		lbl_gold_rate.text = "PLAFOND (%d/%d Or)" % [int(round_gold_earned), int(eff_cap)]
		lbl_gold_rate.add_theme_color_override("font_color", Color(1.0, 0.45, 0.35))
	else:
		lbl_gold_rate.text = "+%.1f/s • %d/%d" % [_get_gold_per_sec(), int(round_gold_earned), int(eff_cap)]
		lbl_gold_rate.add_theme_color_override("font_color", Color(0.95, 0.85, 0.55))
	lbl_units.text = "Unités : %d / %d" % [round_units_created, round_unit_cap]
	lbl_ambiance.text = "Ambiance : " + ("Nuit" if world.ambiance == "night" else "Clair")
	deploy_bar.visible = phase == "deployment"
	if lbl_scout_intel:
		lbl_scout_intel.text = round_scout_text

	# Bloc Commandant style Broken Arrow Médiéval (3 colonnes + Portrait 3D temps réel)
	var sel := _get_selected_allies()
	if inspected_enemy and inspected_enemy.alive:
		var st := inspected_enemy.get_stats()
		_update_portrait_3d(inspected_enemy.type_id)
		portrait_hp_bar.value = 100.0 * float(st["hp"]) / maxf(1.0, float(st["max_hp"]))
		portrait_hp_lbl.text = "%d/%d PV" % [int(st["hp"]), int(st["max_hp"])]
		lbl_sel_name.text = "%s  x%d" % [inspected_enemy.def["name"], st["alive_count"]]
		portrait_badge.text = "ENNEMI — Inspection"
		portrait_badge.add_theme_color_override("font_color", Color(1.0, 0.42, 0.38))
		lbl_sel_stats.text = "ATQ %d  |  Portée %.0fm\n%s" % [int(_get_eff_damage(inspected_enemy)), _get_eff_range(inspected_enemy), inspected_enemy.def["role"]]
		btn_exit_garrison.disabled = true
		btn_stop_unit.disabled = true
		btn_hold_fire.disabled = true
		for ch in passives_box.get_children():
			ch.queue_free()
		for k in stance_btns.keys():
			stance_btns[k].disabled = true
		for fk in formation_btns.keys():
			formation_btns[fk].disabled = true
	elif sel.is_empty():
		_update_portrait_3d("")
		portrait_hp_bar.value = 0.0
		portrait_hp_lbl.text = "—"
		lbl_sel_name.text = "Aucune unité"
		portrait_badge.text = "Cliquez sur un régiment"
		portrait_badge.add_theme_color_override("font_color", Color(0.85, 0.78, 0.58))
		lbl_sel_stats.text = "Clic gauche : sélectionner\nClic droit : déplacer / garnison\nShift+Clic droit : file A → B"
		btn_exit_garrison.disabled = true
		btn_stop_unit.disabled = true
		btn_hold_fire.disabled = true
		for ch in passives_box.get_children():
			ch.queue_free()
		for k in stance_btns.keys():
			stance_btns[k].disabled = true
		for fk in formation_btns.keys():
			formation_btns[fk].disabled = true
	else:
		var lead := sel[0]
		var st := lead.get_stats()
		_update_portrait_3d(lead.type_id)
		portrait_hp_bar.value = 100.0 * float(st["hp"]) / maxf(1.0, float(st["max_hp"]))
		portrait_hp_lbl.text = "%d/%d • %d%%" % [int(st["hp"]), int(st["max_hp"]), int(lead.morale)]
		var vet_str := (" " + lead.get_vet_stars()) if lead.vet_level > 0 else ""
		lbl_sel_name.text = "%s%s  x%d" % [lead.def["name"], vet_str, st["alive_count"]]
		var tags: Array[String] = []
		if lead.control_group > 0: tags.append("G%d" % lead.control_group)
		if lead.cohesion_bonus: tags.append("REMPART")
		if lead.is_stealthed: tags.append("FURTIF")
		if lead.hold_fire: tags.append("FEU OFF")
		if lead.garrison_tower_id != "": tags.append("GARNISON")
		portrait_badge.text = " • ".join(tags) if not tags.is_empty() else GameData.FORMATIONS[lead.formation]["name"]
		portrait_badge.add_theme_color_override("font_color", Color(0.75, 0.92, 1.0))
		var ammo_line := ""
		if lead.max_ammo > 0.0:
			var a_stat := "À SEC ! (Chariot/Dépôt)" if lead.ammo < 0.5 else ("%d/%d" % [int(ceil(lead.ammo)), int(lead.max_ammo)])
			ammo_line = "\n%s : %s" % [lead.ammo_label, a_stat]
		var vet_line := ("\nVétéran %s (+%d%% ATQ)" % [lead.get_vet_stars(), lead.vet_level * 12]) if lead.vet_level > 0 else ""
		lbl_sel_stats.text = "ATQ %d  |  Portée %.0fm  |  Armure %d%%%s%s" % [
			int(_get_eff_damage(lead)), _get_eff_range(lead), int(float(lead.def.get("armor", 0.1)) * 100.0), ammo_line, vet_line
		]
		btn_exit_garrison.disabled = lead.garrison_tower_id == ""
		btn_stop_unit.disabled = false
		btn_hold_fire.disabled = false
		btn_hold_fire.text = "🚫 Feu OFF" if lead.hold_fire else "🎯 Feu ON"
		for k in stance_btns.keys():
			stance_btns[k].disabled = false
			var base_t := "⚔ Attaque" if k == "attack" else ("🛡 Défense" if k == "defend" else "🏃 Repli")
			stance_btns[k].text = ("[%s]" % base_t) if lead.stance == k else base_t
		for fk in formation_btns.keys():
			formation_btns[fk].disabled = false
			var short_t := "▬ Bouclier" if fk == "shieldwall" else ("▲ Coin" if fk == "wedge" else "⁘ Épars")
			formation_btns[fk].text = ("[%s]" % short_t) if lead.formation == fk else short_t
		# Passifs de l'unité
		for ch in passives_box.get_children():
			ch.queue_free()
		for p in GameData.PASSIVES.get(lead.type_id, []):
			var btn := Button.new()
			var unl := unlocked_passives.has(p["id"])
			btn.text = "%s (%s)" % [p["name"], "Actif" if unl else "%d Or" % p["cost"]]
			btn.tooltip_text = p["desc"]
			btn.disabled = unl or gold < float(p["cost"])
			var pid: String = p["id"]
			var pcost: float = float(p["cost"])
			var pname: String = p["name"]
			btn.pressed.connect(func():
				if gold >= pcost and not unlocked_passives.has(pid):
					gold -= pcost
					unlocked_passives[pid] = true
					_show_banner("Passif débloqué : %s !" % pname, 2.5)
					_refresh_hud()
			)
			passives_box.add_child(btn)

	# Panneau Intendant
	if dock_steward.visible:
		for ch in steward_bld_list.get_children():
			ch.queue_free()
		var any_active := false
		for b in domain_buildings:
			var def := _get_domain_def(b["type_id"])
			var row := HBoxContainer.new()
			var lbl := Label.new()
			if def["produces"] != "":
				var st_txt := "EN PAUSE" if b["paused"] else "ACTIF (%d%%)" % int(100.0 * b["progress"] / maxf(1.0, float(def["interval"])))
				if not b["paused"]:
					any_active = true
				lbl.text = "%s — %s" % [def["name"], st_txt]
				row.add_child(lbl)
				var b_tog := Button.new()
				b_tog.text = "Lancer" if b["paused"] else "Pause"
				var bref := b
				b_tog.pressed.connect(func():
					bref["paused"] = not bref["paused"]
					_refresh_hud()
				)
				row.add_child(b_tog)
			else:
				var on_v := world.is_on_gold_vein(b.get("pos", Vector3.ZERO))
				var rate_g := float(def["gold_per_sec"]) * (1.5 if on_v else 1.0)
				lbl.text = "%s (+%.1f Or/s%s)" % [def["name"], rate_g, " ★ Filon" if on_v else ""]
				row.add_child(lbl)
			steward_bld_list.add_child(row)
		btn_toggle_all_prod.text = "Tout mettre en pause" if any_active else "Lancer tout le recrutement"
		if btn_domaine_toggle and rts_cam:
			btn_domaine_toggle.text = "Observer le Front" if rts_cam.view_zone == "domaine" else "Retour au Domaine"

		btn_supply_cart.disabled = gold < 55.0
		for sid in support_btns.keys():
			var cd: float = support_cds[sid]
			support_btns[sid].disabled = cd > 0.0
			var base_name := "Volée de Flèches" if sid == "volley" else ("Souffle de Dragon" if sid == "dragon" else ("Tempête de Givre" if sid == "frost" else "Cor de Ralliement"))
			support_btns[sid].text = "%s (%ds)" % [base_name, ceili(cd)] if cd > 0.0 else base_name

func _get_unit_emblem(type_id: String) -> String:
	match type_id:
		"infantry": return "🛡"
		"archer": return "🏹"
		"assassin": return "🗡"
		"sniper": return "🎯"
		"knight": return "♞"
		"mage": return "✦"
		"grand_archmage": return "✴"
		"mana_golem": return "💎"
		"healer": return "✚"
		"pikeman": return "⚔"
		"trebuchet": return "⚙"
		"witcher": return "🐺"
		"supply_cart": return "📦"
		_: return "⚔"

func _get_tower_by_id(tid: String) -> Dictionary:
	for tw in world.towers:
		if tw["id"] == tid:
			return tw
	return {}

func _spawn_boss_telegraph(pos: Vector3, radius: float, dmg: float, dur: float) -> void:
	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.22
	disc.mesh = cyl
	disc.position = Vector3(pos.x, world.get_height_at(pos.x, pos.z) + 0.16, pos.z)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.12, 0.12, 0.45)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.15, 0.1)
	mat.emission_energy_multiplier = 2.2
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	disc.material_override = mat
	fx_root.add_child(disc)
	telegraphs.append({"node": disc, "pos": pos, "radius": radius, "dmg": dmg, "timer": dur})

func _update_telegraphs_and_pings(delta: float) -> void:
	for i in range(telegraphs.size() - 1, -1, -1):
		var tg: Dictionary = telegraphs[i]
		tg["timer"] -= delta
		if tg["timer"] <= 0.0:
			Effects3D.spawn_fire_explosion(fx_root, tg["pos"], tg["radius"])
			sfx.play("fire")
			_apply_splash(tg["pos"], tg["radius"], tg["dmg"], "enemy")
			if is_instance_valid(tg["node"]):
				tg["node"].queue_free()
			telegraphs.remove_at(i)
	for i in range(pings.size() - 1, -1, -1):
		pings[i]["timer"] -= delta
		if pings[i]["timer"] <= 0.0:
			pings.remove_at(i)

func _spawn_coop_ping(pos: Vector3, label: String) -> void:
	if net.is_online:
		rpc("rpc_ping", pos, label)
	else:
		_add_ping_local(pos, label)

@rpc("any_peer", "call_local", "reliable")
func rpc_ping(pos: Vector3, label: String) -> void:
	_add_ping_local(pos, label)

func _add_ping_local(pos: Vector3, label: String) -> void:
	pings.append({"pos": pos, "label": label, "timer": 4.5})
	sfx.play("select")

func _send_supply_cart() -> void:
	if net.is_online and not net.is_host:
		rpc_id(1, "rpc_send_supply_cart")
		return
	_send_supply_cart_local()

@rpc("any_peer", "call_local", "reliable")
func rpc_send_supply_cart() -> void:
	if net.is_online and not net.is_host:
		return
	_send_supply_cart_local()

func _send_supply_cart_local() -> void:
	if gold < 55.0:
		return
	gold -= 55.0
	var cart := _spawn_regiment("supply_cart", BattleWorld3D.FRONT_PORTAL_POS + Vector3(2.0, 0.0, 0.0), "defend")
	cart.issue_move(Vector3(72.0, 0, 56.0), world, false)
	sfx.play("order")
	_show_banner("Chariot de Ravitaillement envoyé vers le Front !", 2.4)
	_refresh_hud()

func _perform_fusion(fid: String) -> void:
	if net.is_online and not net.is_host:
		rpc_id(1, "rpc_perform_fusion", fid)
		return
	_perform_fusion_local(fid)

@rpc("any_peer", "call_local", "reliable")
func rpc_perform_fusion(fid: String) -> void:
	if net.is_online and not net.is_host:
		return
	_perform_fusion_local(fid)

func _perform_fusion_local(fid: String) -> void:
	var rec: Dictionary = {}
	for f in GameData.FUSIONS:
		if f["id"] == fid:
			rec = f
			break
	if rec.is_empty() or gold < float(rec["cost"]):
		return
	var reg_a: Regiment3D = null
	var reg_b: Regiment3D = null
	for r in regiments:
		if not r.alive or r.team != "ally":
			continue
		if reg_a == null and r.type_id == rec["a"]:
			reg_a = r
		elif reg_b == null and r != reg_a and r.type_id == rec["b"]:
			reg_b = r
	if reg_a == null or reg_b == null:
		_show_banner("Fusion impossible : il faut %s !" % rec["label"], 2.4)
		return
	gold -= float(rec["cost"])
	var spawn_pos := reg_a.position
	reg_a.alive = false
	reg_a.visible = false
	reg_b.alive = false
	reg_b.visible = false
	var fused := _spawn_regiment(rec["result"], spawn_pos, "attack")
	Effects3D.spawn_rally_wave(fx_root, spawn_pos, 6.5)
	sfx.play("horn")
	_show_banner("FUSION RÉUSSIE : %s !" % fused.def["name"], 3.0)
	_refresh_hud()
