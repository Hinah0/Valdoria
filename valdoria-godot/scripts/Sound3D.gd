class_name Sound3D
extends Node

# Synthétiseur audio natif Godot 4 (zéro fichier audio requis, latence ultra-faible)
# Génère des sons médiévaux nets : épée, arc, explosion de feu, givre, cor de guerre, soin, clic d'ordre

var muted := false
var _sample_rate := 22050.0
var _cache: Dictionary = {}

func _ready() -> void:
	_cache["select"] = _make_tone(520.0, 680.0, 0.08, 0.16, false)
	_cache["order"] = _make_tone(360.0, 480.0, 0.10, 0.18, false)
	_cache["sword"] = _make_tone(640.0, 180.0, 0.11, 0.18, true)
	_cache["bow"] = _make_tone(420.0, 880.0, 0.09, 0.14, true)
	_cache["fire"] = _make_tone(150.0, 48.0, 0.36, 0.26, true)
	_cache["frost"] = _make_tone(920.0, 440.0, 0.32, 0.20, true)
	_cache["horn"] = _make_tone(220.0, 293.0, 0.55, 0.24, false)
	_cache["heal"] = _make_tone(587.0, 880.0, 0.22, 0.14, false)

func play(sfx_name: String) -> void:
	if muted or not _cache.has(sfx_name):
		return
	var p := AudioStreamPlayer.new()
	p.stream = _cache[sfx_name]
	p.volume_db = -6.0
	add_child(p)
	p.finished.connect(p.queue_free)
	p.play()

func _make_tone(f_start: float, f_end: float, dur: float, amp: float, add_noise: bool) -> AudioStreamWAV:
	var n := int(_sample_rate * dur)
	var data := PackedByteArray()
	data.resize(n * 2)
	var phase := 0.0
	for i in range(n):
		var t := float(i) / float(n)
		var freq := lerpf(f_start, f_end, t)
		phase += TAU * freq / _sample_rate
		var env := (1.0 - t) * minf(1.0, t * 25.0)
		var sample := sin(phase) * 0.75 + sin(phase * 2.0) * 0.25
		if add_noise:
			sample = sample * 0.55 + randf_range(-1.0, 1.0) * 0.45
		var v := int(clampf(sample * env * amp, -1.0, 1.0) * 32767.0)
		data[i * 2] = v & 0xFF
		data[i * 2 + 1] = (v >> 8) & 0xFF
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = int(_sample_rate)
	wav.stereo = false
	wav.data = data
	return wav
