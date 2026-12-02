// Moteur sonore WebAudio (zéro fichier externe) : sons de sélection par unité (style Warcraft / Broken Arrow), ordres & soutiens
window.SoundFX = (function () {
  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = 'triangle', volume = 0.12, delay = 0, slideTo = null) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noise(duration, volume = 0.08, delay = 0, highpass = 800) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const bufferSize = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;

    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = highpass;

    const gain = c.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  // Son distinct à la sélection de chaque type d'unité
  function playUnitSelect(typeId) {
    switch (typeId) {
      case 'infantry':
        // Choc métallique d'épée sur bouclier
        noise(0.11, 0.11, 0, 2200);
        tone(340, 0.14, 'sawtooth', 0.07, 0, 220);
        tone(520, 0.12, 'triangle', 0.08, 0.05);
        break;
      case 'archer':
        // Corde d'arc tendue + relâchement sec
        tone(210, 0.16, 'triangle', 0.11, 0, 390);
        noise(0.07, 0.07, 0.06, 3000);
        break;
      case 'knight':
        // Double sabot + cor de cavalerie bref
        tone(110, 0.07, 'sine', 0.14, 0, 70);
        tone(125, 0.07, 'sine', 0.14, 0.09, 75);
        tone(330, 0.22, 'sawtooth', 0.08, 0.14, 440);
        break;
      case 'mage':
        // Carillon arcanique cristallin
        tone(587, 0.22, 'sine', 0.09, 0);
        tone(880, 0.28, 'sine', 0.08, 0.06);
        tone(1174, 0.3, 'triangle', 0.06, 0.12);
        break;
      case 'runic_knight':
        // Cor grave + résonance runique
        tone(220, 0.24, 'sawtooth', 0.08, 0, 293);
        tone(659, 0.28, 'sine', 0.09, 0.06);
        tone(987, 0.3, 'sine', 0.07, 0.12);
        break;
      case 'fire_archer':
        // Corde + crépitement de flamme
        tone(260, 0.15, 'triangle', 0.1, 0, 420);
        noise(0.2, 0.1, 0.05, 1100);
        break;
      case 'royal_guard':
        // Martèlement lourd de boucliers dorés
        tone(150, 0.18, 'square', 0.09, 0, 110);
        tone(440, 0.2, 'triangle', 0.09, 0.06);
        tone(554, 0.24, 'triangle', 0.08, 0.12);
        break;
      default:
        tone(420, 0.1, 'triangle', 0.08);
    }
  }

  function playOrder(kind) {
    if (kind === 'move') {
      tone(320, 0.09, 'triangle', 0.08, 0, 460);
    } else if (kind === 'attack') {
      tone(280, 0.12, 'sawtooth', 0.09, 0, 420);
      tone(420, 0.14, 'sawtooth', 0.08, 0.07, 520);
    } else if (kind === 'defend') {
      tone(240, 0.15, 'square', 0.07, 0, 190);
      noise(0.08, 0.07, 0.03, 1800);
    } else if (kind === 'retreat') {
      tone(520, 0.12, 'triangle', 0.09, 0, 310);
      tone(390, 0.14, 'triangle', 0.08, 0.09, 260);
    }
  }

  function playResearchStart() {
    tone(440, 0.12, 'sine', 0.08, 0);
    tone(554, 0.14, 'sine', 0.08, 0.08);
  }

  function playResearchDone() {
    tone(523, 0.15, 'triangle', 0.1, 0);
    tone(659, 0.15, 'triangle', 0.1, 0.1);
    tone(784, 0.28, 'triangle', 0.11, 0.2);
  }

  function playSupport(supportId) {
    if (supportId === 'dragon_breath') {
      tone(110, 0.55, 'sawtooth', 0.13, 0, 65);
      noise(0.7, 0.14, 0.05, 650);
    } else if (supportId === 'arrow_volley') {
      for (let i = 0; i < 4; i++) noise(0.1, 0.07, i * 0.08, 2600);
    } else if (supportId === 'rally_horn') {
      tone(293, 0.25, 'sawtooth', 0.09, 0);
      tone(440, 0.38, 'sawtooth', 0.1, 0.18);
    }
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  function isMuted() {
    return muted;
  }

  return {
    playUnitSelect,
    playOrder,
    playResearchStart,
    playResearchDone,
    playSupport,
    toggleMute,
    isMuted,
  };
})();
