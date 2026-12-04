class_name Overlay2D
extends Control

# Dessine à 120 FPS par-dessus la scène 3D :
# - Cadre de sélection doré (clic gauche glissé)
# - Barres de PV + Barre de visée (~1s) + Badges (REMPART / FURTIF / Hauteur)
# - Trajets programmés (Shift + Clic droit : 1 -> 2 -> 3)
# - Noms des 6 Points Stratégiques

var main_ref: Node = null
var drag_rect: Rect2 = Rect2()
var is_dragging: bool = false

func get_minimap_rect() -> Rect2:
	var vp := get_viewport_rect().size
	return Rect2(14.0, vp.y - 144.0, 204.0, 130.0)

func minimap_to_world(screen_pos: Vector2) -> Variant:
	var mm := get_minimap_rect()
	if not mm.has_point(screen_pos):
		return null
	var fx := (screen_pos.x - mm.position.x) / mm.size.x
	var fz := (screen_pos.y - mm.position.y) / mm.size.y
	return Vector3(fx * BattleWorld3D.MAP_W, 0.0, fz * BattleWorld3D.MAP_H)

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)

func _process(_delta: float) -> void:
	queue_redraw()

func _draw() -> void:
	if main_ref == null or main_ref.rts_cam == null:
		return
	var cam: Camera3D = main_ref.rts_cam.camera
	var font := ThemeDB.fallback_font

	# 1. Noms des 6 Points Stratégiques
	for cp in main_ref.world.capture_points:
		var wp: Vector3 = cp["pos"] + Vector3(0, 5.2, 0)
		if cam.is_position_behind(wp):
			continue
		var sp := cam.unproject_position(wp)
		var col := Color(0.35, 0.72, 1.0) if cp["owner"] == "ally" else (Color(1.0, 0.35, 0.35) if cp["owner"] == "enemy" else Color(0.95, 0.9, 0.72))
		var txt: String = cp["name"]
		var sz := font.get_string_size(txt, HORIZONTAL_ALIGNMENT_CENTER, -1, 12)
		draw_rect(Rect2(sp.x - sz.x * 0.5 - 5, sp.y - 12, sz.x + 10, 16), Color(0.08, 0.06, 0.04, 0.82))
		draw_string(font, Vector2(sp.x - sz.x * 0.5, sp.y), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, col)

	# 2. Barres de PV, Visée, Badges & Waypoints des régiments 3D
	for reg in main_ref.regiments:
		if not reg.alive or not reg.visible:
			continue
		# Trajet Shift + Clic droit pour les unités alliées sélectionnées
		if reg.selected and reg.team == "ally" and reg.waypoints.size() > 0:
			var prev: Vector3 = reg.position + Vector3(0, 0.35, 0)
			for idx in range(reg.waypoints.size()):
				var wp: Vector3 = reg.waypoints[idx] + Vector3(0, 0.35, 0)
				if not cam.is_position_behind(prev) and not cam.is_position_behind(wp):
					var p1 := cam.unproject_position(prev)
					var p2 := cam.unproject_position(wp)
					draw_dashed_line(p1, p2, Color(0.98, 0.82, 0.25, 0.88), 2.0, 6.0)
					draw_circle(p2, 8.0 if reg.waypoints.size() > 1 else 5.0, Color(0.12, 0.08, 0.04, 0.92))
					draw_arc(p2, 8.0 if reg.waypoints.size() > 1 else 5.0, 0, TAU, 16, Color(0.98, 0.82, 0.25), 1.8)
					if reg.waypoints.size() > 1:
						draw_string(font, Vector2(p2.x - 3.5, p2.y + 4), str(idx + 1), HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color(1.0, 0.92, 0.65))
				prev = wp

		var head: Vector3 = reg.position + Vector3(0, 2.75 if not reg.def.get("is_boss", false) else 4.2, 0)
		if cam.is_position_behind(head):
			continue
		var sp := cam.unproject_position(head)
		var st: Dictionary = reg.get_stats()
		var hp_ratio := clampf(st["hp"] / st["max_hp"], 0.0, 1.0)
		var bar_w := 64.0 if reg.def.get("is_boss", false) else 44.0
		var bx := sp.x - bar_w * 0.5
		var by := sp.y

		# Barre de PV
		draw_rect(Rect2(bx - 1, by - 1, bar_w + 2, 7), Color(0.08, 0.06, 0.04, 0.9))
		var hp_col := Color(0.32, 0.88, 0.45) if reg.team == "ally" else Color(0.95, 0.32, 0.32)
		draw_rect(Rect2(bx, by, maxf(2.0, bar_w * hp_ratio), 5), hp_col)

		# Barre de visée / lancement d'attaque (~1s) pour les unités à distance
		if st["windup_ratio"] > 0.02:
			draw_rect(Rect2(bx - 1, by - 7, bar_w + 2, 5), Color(0.08, 0.06, 0.04, 0.9))
			draw_rect(Rect2(bx, by - 6, maxf(2.0, bar_w * clampf(st["windup_ratio"], 0.0, 1.0)), 3), Color(0.98, 0.82, 0.22))

		# Barre de Moral (bleue / orange en déroute) sous la barre de PV
		if reg.morale < 96.0:
			var mcol := Color(1.0, 0.52, 0.15) if reg.routed else Color(0.28, 0.72, 1.0)
			draw_rect(Rect2(bx, by + 6, maxf(1.0, bar_w * clampf(reg.morale / 100.0, 0.0, 1.0)), 2.5), mcol)

		# Badges tactiques (À Sec / Vétéran / Groupe / Garnison / Déroute / Rempart / Furtif / Hauteur)
		var badge := ""
		var bcol := Color(0.98, 0.82, 0.25)
		if reg.max_ammo > 0.0 and reg.ammo < 0.5 and reg.team == "ally":
			badge = "À SEC !"
			bcol = Color(1.0, 0.28, 0.25)
		elif reg.garrison_tower_id != "":
			badge = "GARNISON"
			bcol = Color(1.0, 0.92, 0.55)
		elif reg.routed:
			badge = "DÉROUTE"
			bcol = Color(1.0, 0.45, 0.15)
		elif reg.is_stealthed and reg.team == "ally":
			badge = "FURTIF"
			bcol = Color(0.52, 0.96, 0.62)
		elif reg.cohesion_bonus and reg.team == "ally":
			badge = "REMPART"
			bcol = Color(0.98, 0.82, 0.28)
		if reg.vet_level > 0 and reg.team == "ally":
			badge = reg.get_vet_stars() + (" " + badge if badge != "" else "")
		if reg.control_group > 0 and reg.team == "ally":
			badge = ("[G%d] " % reg.control_group) + badge
		var elev: int = main_ref.world.get_elevation_level(reg.position.x, reg.position.z)
		if elev > 0 and reg.team == "ally":
			badge = (badge + " " if badge != "" else "") + ("^^" if elev == 2 else "^")
		if badge != "":
			var bsz := font.get_string_size(badge, HORIZONTAL_ALIGNMENT_CENTER, -1, 11)
			draw_string(font, Vector2(sp.x - bsz.x * 0.5, by - 9), badge, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, bcol)

	# 2b. Prévisualisation de la Ligne de Front glissée (Ctrl + Clic droit glissé)
	if main_ref.frontline_dragging:
		var fp1: Vector3 = main_ref.frontline_world_start + Vector3(0, 0.45, 0)
		var fp2: Vector3 = main_ref.frontline_world_end + Vector3(0, 0.45, 0)
		var span := fp2 - fp1
		span.y = 0.0
		if span.length() >= 2.0 and not cam.is_position_behind(fp1) and not cam.is_position_behind(fp2):
			var sp1 := cam.unproject_position(fp1)
			var sp2 := cam.unproject_position(fp2)
			draw_line(sp1, sp2, Color(1.0, 0.86, 0.28, 0.95), 3.0)
			var ldir := span.normalized()
			var fdir := Vector3(-ldir.z, 0.0, ldir.x).normalized()
			var sel_cnt := 0
			for r in main_ref.regiments:
				if r.alive and r.team == "ally" and r.selected:
					sel_cnt += 1
			for i in range(maxi(1, sel_cnt)):
				var t := 0.5 if sel_cnt <= 1 else float(i) / float(sel_cnt - 1)
				var wp := fp1.lerp(fp2, t)
				var tip := wp + fdir * 3.2
				if not cam.is_position_behind(wp) and not cam.is_position_behind(tip):
					var sw := cam.unproject_position(wp)
					var stp := cam.unproject_position(tip)
					draw_circle(sw, 5.0, Color(1.0, 0.86, 0.28, 0.95))
					draw_line(sw, stp, Color(0.45, 0.95, 1.0, 0.95), 2.5)

	# 2b. Barres de PV des Tours de Guet endommagées
	for tw in main_ref.world.towers:
		if tw["destroyed"] or float(tw["hp"]) >= float(tw["max_hp"]) * 0.99:
			continue
		var tp: Vector3 = tw["pos"] + Vector3(0, 9.6, 0)
		if cam.is_position_behind(tp):
			continue
		var tsp := cam.unproject_position(tp)
		var tratio := clampf(float(tw["hp"]) / float(tw["max_hp"]), 0.0, 1.0)
		draw_rect(Rect2(tsp.x - 24, tsp.y - 4, 48, 7), Color(0.08, 0.06, 0.04, 0.9))
		draw_rect(Rect2(tsp.x - 23, tsp.y - 3, maxf(2.0, 46.0 * tratio), 5), Color(0.96, 0.62, 0.12))

	# 2c. Étiquettes des Portails 3D & Bâtiments du Domaine (PAUSE / ACTIF)
	for pinfo in [[BattleWorld3D.DOMAINE_PORTAL_POS, "PORTAIL VERS LE FRONT"], [BattleWorld3D.FRONT_PORTAL_POS, "PORTAIL DES RENFORTS"]]:
		var pp3: Vector3 = pinfo[0] + Vector3(0, 6.2, 0)
		if not cam.is_position_behind(pp3):
			var psp := cam.unproject_position(pp3)
			var ptxt: String = pinfo[1]
			var psz := font.get_string_size(ptxt, HORIZONTAL_ALIGNMENT_CENTER, -1, 12)
			draw_rect(Rect2(psp.x - psz.x * 0.5 - 6, psp.y - 12, psz.x + 12, 16), Color(0.10, 0.05, 0.18, 0.88))
			draw_string(font, Vector2(psp.x - psz.x * 0.5, psp.y), ptxt, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(0.55, 0.90, 1.0))

	for b in main_ref.domain_buildings:
		var bpos: Vector3 = b.get("pos", Vector3.ZERO) + Vector3(0, 5.4, 0)
		if bpos.x >= 0.0 or cam.is_position_behind(bpos):
			continue
		var bsp := cam.unproject_position(bpos)
		var bdef: Dictionary = main_ref._get_domain_def(b["type_id"])
		var btxt := ""
		var bcol := Color(1.0, 0.86, 0.35)
		if bdef.get("produces", "") != "":
			if b["paused"]:
				btxt = "%s [PAUSE]" % bdef["name"]
				bcol = Color(1.0, 0.72, 0.25)
			else:
				var pct := int(100.0 * float(b["progress"]) / maxf(1.0, float(bdef["interval"])))
				btxt = "%s (%d%%)" % [bdef["name"], pct]
				bcol = Color(0.45, 0.85, 1.0)
		else:
			var on_v: bool = main_ref.world.is_on_gold_vein(b.get("pos", Vector3.ZERO))
			var rate := float(bdef.get("gold_per_sec", 0.0)) * (1.5 if on_v else 1.0)
			btxt = "+%.1f Or/s%s" % [rate, " ★" if on_v else ""]
		var bsz := font.get_string_size(btxt, HORIZONTAL_ALIGNMENT_CENTER, -1, 11)
		draw_rect(Rect2(bsp.x - bsz.x * 0.5 - 5, bsp.y - 11, bsz.x + 10, 15), Color(0.08, 0.06, 0.04, 0.86))
		draw_string(font, Vector2(bsp.x - bsz.x * 0.5, bsp.y), btxt, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, bcol)

	# 2d. Pings tactiques Coop
	for ping in main_ref.pings:
		var pp: Vector3 = ping["pos"] + Vector3(0, 1.5, 0)
		if cam.is_position_behind(pp):
			continue
		var psp := cam.unproject_position(pp)
		var pr := 10.0 + fmod(Time.get_ticks_msec() * 0.04, 18.0)
		draw_arc(psp, pr, 0, TAU, 20, Color(0.45, 0.82, 1.0), 2.0)
		draw_string(font, Vector2(psp.x - 36, psp.y - 16), ping["label"], HORIZONTAL_ALIGNMENT_LEFT, -1, 12, Color(0.65, 0.92, 1.0))

	# 3. Minimap tactique interactive en bas à gauche
	_draw_minimap()

	# 4. Cadre de sélection au clic gauche glissé
	if is_dragging and drag_rect.size.length() > 6.0:
		draw_rect(drag_rect, Color(0.95, 0.78, 0.30, 0.16))
		draw_rect(drag_rect, Color(0.95, 0.78, 0.30, 0.92), false, 1.8)

func _draw_minimap() -> void:
	var mm := get_minimap_rect()
	draw_rect(Rect2(mm.position - Vector2(3, 3), mm.size + Vector2(6, 6)), Color(0.10, 0.07, 0.05, 0.94))
	draw_rect(mm, Color(0.19, 0.36, 0.16, 0.95))
	# Rivière
	var rx_mid := mm.position.x + mm.size.x * 0.5
	draw_rect(Rect2(rx_mid - 4, mm.position.y, 8, mm.size.y), Color(0.16, 0.48, 0.78))
	# 3 Ponts
	for bz in BattleWorld3D.BRIDGE_ZS:
		var by: float = mm.position.y + (float(bz) / BattleWorld3D.MAP_H) * mm.size.y
		draw_rect(Rect2(rx_mid - 6, by - 2.5, 12, 5), Color(0.66, 0.56, 0.42))
	# Points stratégiques
	for cp in main_ref.world.capture_points:
		var cpos: Vector3 = cp["pos"]
		var cx: float = mm.position.x + (cpos.x / BattleWorld3D.MAP_W) * mm.size.x
		var cz: float = mm.position.y + (cpos.z / BattleWorld3D.MAP_H) * mm.size.y
		var col := Color(0.32, 0.72, 1.0) if cp["owner"] == "ally" else (Color(0.95, 0.28, 0.28) if cp["owner"] == "enemy" else Color(0.96, 0.86, 0.35))
		draw_rect(Rect2(cx - 2.5, cz - 2.5, 5, 5), col)
	# Régiments
	for reg in main_ref.regiments:
		if not reg.alive or not reg.visible:
			continue
		var ux: float = mm.position.x + (float(reg.position.x) / BattleWorld3D.MAP_W) * mm.size.x
		var uz: float = mm.position.y + (float(reg.position.z) / BattleWorld3D.MAP_H) * mm.size.y
		var ucol := (Color(1.0, 0.88, 0.25) if reg.selected else Color(0.35, 0.75, 1.0)) if reg.team == "ally" else Color(1.0, 0.30, 0.30)
		draw_circle(Vector2(ux, uz), 3.0 if reg.team == "ally" else 2.6, ucol)
	# Position caméra
	var tpos: Vector3 = main_ref.rts_cam.target_pos
	var cam_x: float = mm.position.x + (tpos.x / BattleWorld3D.MAP_W) * mm.size.x
	var cam_z: float = mm.position.y + (tpos.z / BattleWorld3D.MAP_H) * mm.size.y
	draw_rect(Rect2(cam_x - 14, cam_z - 9, 28, 18), Color(1, 1, 1, 0.85), false, 1.3)
	draw_rect(Rect2(mm.position - Vector2(3, 3), mm.size + Vector2(6, 6)), Color(0.76, 0.58, 0.25), false, 2.2)
