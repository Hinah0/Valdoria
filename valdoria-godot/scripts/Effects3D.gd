class_name Effects3D
extends Node

# Effets visuels 3D natifs Godot 4 (GPUParticles3D, ondes de choc, Dragon 3D, pluie de flèches, givre)

static func spawn_fire_explosion(parent: Node3D, pos: Vector3, radius: float = 4.5) -> void:
	var root := Node3D.new()
	root.position = pos + Vector3(0, 0.4, 0)
	parent.add_child(root)

	# Flash lumineux orange dynamique
	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.48, 0.12)
	light.light_energy = 5.0
	light.omni_range = radius * 3.0
	root.add_child(light)

	# Particules de braises et flammes
	var p := GPUParticles3D.new()
	p.amount = 36
	p.lifetime = 0.65
	p.one_shot = true
	p.explosiveness = 0.92
	var mat := ParticleProcessMaterial.new()
	mat.direction = Vector3(0, 1, 0)
	mat.spread = 85.0
	mat.initial_velocity_min = 3.5
	mat.initial_velocity_max = 9.5
	mat.gravity = Vector3(0, -8.0, 0)
	mat.scale_min = 0.25
	mat.scale_max = 0.55
	p.process_material = mat
	var sm := SphereMesh.new()
	sm.radius = 0.35
	sm.height = 0.7
	var smat := StandardMaterial3D.new()
	smat.albedo_color = Color(1.0, 0.45, 0.08)
	smat.emission_enabled = true
	smat.emission = Color(1.0, 0.55, 0.1)
	smat.emission_energy_multiplier = 3.0
	sm.material = smat
	p.draw_pass_1 = sm
	p.emitting = true
	root.add_child(p)

	# Onde de choc au sol
	var ring := _make_expanding_ring(radius, Color(1.0, 0.45, 0.1, 0.8))
	root.add_child(ring)

	var tw := parent.create_tween()
	tw.set_parallel(true)
	tw.tween_property(light, "light_energy", 0.0, 0.65)
	tw.tween_property(ring, "scale", Vector3(1.0, 1.0, 1.0), 0.45).from(Vector3(0.15, 1.0, 0.15))
	tw.chain().tween_callback(root.queue_free)

static func spawn_frost_nova(parent: Node3D, pos: Vector3, radius: float = 9.0) -> void:
	var root := Node3D.new()
	root.position = pos + Vector3(0, 0.25, 0)
	parent.add_child(root)

	var light := OmniLight3D.new()
	light.light_color = Color(0.35, 0.82, 1.0)
	light.light_energy = 4.2
	light.omni_range = radius * 2.2
	root.add_child(light)

	var disc := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = radius
	cyl.bottom_radius = radius
	cyl.height = 0.18
	disc.mesh = cyl
	var dmat := StandardMaterial3D.new()
	dmat.albedo_color = Color(0.45, 0.88, 1.0, 0.42)
	dmat.emission_enabled = true
	dmat.emission = Color(0.35, 0.85, 1.0)
	dmat.emission_energy_multiplier = 1.4
	dmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	disc.material_override = dmat
	root.add_child(disc)

	var p := GPUParticles3D.new()
	p.amount = 48
	p.lifetime = 1.2
	p.one_shot = true
	p.explosiveness = 0.75
	var mat := ParticleProcessMaterial.new()
	mat.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_RING
	mat.emission_ring_radius = radius
	mat.emission_ring_inner_radius = 1.0
	mat.direction = Vector3(0, 1, 0)
	mat.initial_velocity_min = 1.8
	mat.initial_velocity_max = 4.5
	mat.gravity = Vector3(0, -2.5, 0)
	p.process_material = mat
	var bm := BoxMesh.new()
	bm.size = Vector3(0.35, 0.35, 0.35)
	var bmat := StandardMaterial3D.new()
	bmat.albedo_color = Color(0.75, 0.96, 1.0)
	bmat.emission_enabled = true
	bmat.emission = Color(0.45, 0.88, 1.0)
	bmat.emission_energy_multiplier = 2.0
	bm.material = bmat
	p.draw_pass_1 = bm
	p.emitting = true
	root.add_child(p)

	var tw := parent.create_tween()
	tw.set_parallel(true)
	tw.tween_property(light, "light_energy", 0.0, 1.6)
	tw.tween_property(disc, "scale", Vector3(1.05, 1.0, 1.05), 0.35).from(Vector3(0.1, 1.0, 0.1))
	tw.chain().tween_interval(1.2)
	tw.chain().tween_callback(root.queue_free)

static func spawn_arrow_volley(parent: Node3D, pos: Vector3, radius: float = 9.0) -> void:
	var root := Node3D.new()
	root.position = pos
	parent.add_child(root)

	var amesh := BoxMesh.new()
	amesh.size = Vector3(0.08, 1.35, 0.08)
	var amat := StandardMaterial3D.new()
	amat.albedo_color = Color(0.95, 0.92, 0.78)
	amat.emission_enabled = true
	amat.emission = Color(0.95, 0.85, 0.55)
	amat.emission_energy_multiplier = 0.8

	var tw := parent.create_tween()
	tw.set_parallel(true)
	for i in range(26):
		var a := MeshInstance3D.new()
		a.mesh = amesh
		a.material_override = amat
		var ang := randf_range(0.0, TAU)
		var rad := sqrt(randf()) * radius
		var gx := cos(ang) * rad
		var gz := sin(ang) * rad
		a.position = Vector3(gx - 4.0, 18.0 + randf_range(0.0, 6.0), gz)
		a.rotation_degrees = Vector3(0, 0, -14)
		root.add_child(a)
		var delay := randf_range(0.0, 0.45)
		tw.tween_property(a, "position", Vector3(gx, 0.4, gz), 0.42).set_delay(delay)
	tw.chain().tween_interval(0.5)
	tw.chain().tween_callback(root.queue_free)

static func spawn_dragon_flyby(parent: Node3D, target_pos: Vector3) -> void:
	var dragon := Node3D.new()
	dragon.position = target_pos + Vector3(-28.0, 9.5, 0.0)
	parent.add_child(dragon)

	# Silhouette 3D stylisée de Dragon rouge ailé !
	var body_mat := StandardMaterial3D.new()
	body_mat.albedo_color = Color(0.72, 0.10, 0.10)
	body_mat.emission_enabled = true
	body_mat.emission = Color(0.55, 0.12, 0.05)
	body_mat.emission_energy_multiplier = 0.6

	var body := MeshInstance3D.new()
	var bmesh := BoxMesh.new()
	bmesh.size = Vector3(5.2, 1.3, 1.6)
	body.mesh = bmesh
	body.material_override = body_mat
	dragon.add_child(body)

	for side in [-1.0, 1.0]:
		var wing := MeshInstance3D.new()
		var wmesh := BoxMesh.new()
		wmesh.size = Vector3(2.8, 0.18, 6.2)
		wing.mesh = wmesh
		wing.position = Vector3(0.2, 0.4, side * 3.4)
		wing.rotation_degrees.x = side * 14.0
		wing.material_override = body_mat
		dragon.add_child(wing)

	var flame_light := OmniLight3D.new()
	flame_light.light_color = Color(1.0, 0.45, 0.08)
	flame_light.light_energy = 6.0
	flame_light.omni_range = 24.0
	flame_light.position = Vector3(2.8, -2.5, 0)
	dragon.add_child(flame_light)

	var tw := parent.create_tween()
	tw.tween_property(dragon, "position", target_pos + Vector3(30.0, 10.5, 0.0), 1.65)
	tw.tween_callback(dragon.queue_free)
	spawn_fire_explosion(parent, target_pos, 10.0)

static func spawn_rally_wave(parent: Node3D, pos: Vector3, radius: float = 12.0) -> void:
	var root := Node3D.new()
	root.position = pos + Vector3(0, 0.25, 0)
	parent.add_child(root)
	var ring := _make_expanding_ring(radius, Color(1.0, 0.85, 0.25, 0.9))
	root.add_child(ring)
	var light := OmniLight3D.new()
	light.light_color = Color(1.0, 0.88, 0.35)
	light.light_energy = 4.0
	light.omni_range = radius * 1.8
	root.add_child(light)
	var tw := parent.create_tween()
	tw.set_parallel(true)
	tw.tween_property(ring, "scale", Vector3(1.0, 1.0, 1.0), 0.75).from(Vector3(0.1, 1.0, 0.1))
	tw.tween_property(light, "light_energy", 0.0, 0.9)
	tw.chain().tween_callback(root.queue_free)

static func spawn_heal_sparkle(parent: Node3D, pos: Vector3) -> void:
	var m := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.22
	sm.height = 0.44
	m.mesh = sm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.32, 0.98, 0.52)
	mat.emission_enabled = true
	mat.emission = Color(0.32, 0.98, 0.52)
	mat.emission_energy_multiplier = 2.4
	m.material_override = mat
	m.position = pos + Vector3(randf_range(-1.2, 1.2), 0.8, randf_range(-1.2, 1.2))
	parent.add_child(m)
	var tw := parent.create_tween()
	tw.tween_property(m, "position:y", m.position.y + 2.4, 0.7)
	tw.tween_callback(m.queue_free)

static func spawn_hit_spark(parent: Node3D, pos: Vector3, col: Color = Color(1.0, 0.88, 0.45)) -> void:
	var m := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.28, 0.28, 0.28)
	m.mesh = bm
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 2.8
	m.material_override = mat
	m.position = pos + Vector3(0, 1.1, 0)
	parent.add_child(m)
	var tw := parent.create_tween()
	tw.tween_property(m, "scale", Vector3(0.05, 0.05, 0.05), 0.22).from(Vector3(1.3, 1.3, 1.3))
	tw.tween_callback(m.queue_free)

static func _make_expanding_ring(radius: float, col: Color) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var t := TorusMesh.new()
	t.inner_radius = maxf(0.4, radius - 0.35)
	t.outer_radius = radius
	mi.mesh = t
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mat.emission_enabled = true
	mat.emission = col
	mat.emission_energy_multiplier = 2.0
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = mat
	return mi
