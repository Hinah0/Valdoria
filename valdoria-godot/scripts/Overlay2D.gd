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

		# Badges tactiques (Rempart / Furtif / Hauteur)
		var badge := ""
		var bcol := Color(0.98, 0.82, 0.25)
		if reg.is_stealthed and reg.team == "ally":
			badge = "FURTIF"
			bcol = Color(0.52, 0.96, 0.62)
		elif reg.cohesion_bonus and reg.team == "ally":
			badge = "REMPART"
			bcol = Color(0.98, 0.82, 0.28)
		var elev: int = main_ref.world.get_elevation_level(reg.position.x, reg.position.z)
		if elev > 0 and reg.team == "ally":
			badge = (badge + " " if badge != "" else "") + ("^^" if elev == 2 else "^")
		if badge != "":
			var bsz := font.get_string_size(badge, HORIZONTAL_ALIGNMENT_CENTER, -1, 11)
			draw_string(font, Vector2(sp.x - bsz.x * 0.5, by - 9), badge, HORIZONTAL_ALIGNMENT_LEFT, -1, 11, bcol)

	# 3. Cadre de sélection au clic gauche glissé
	if is_dragging and drag_rect.size.length() > 6.0:
		draw_rect(drag_rect, Color(0.95, 0.78, 0.30, 0.16))
		draw_rect(drag_rect, Color(0.95, 0.78, 0.30, 0.92), false, 1.8)
