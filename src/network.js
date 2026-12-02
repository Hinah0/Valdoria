// Couche multijoueur en ligne Peer-to-Peer (WebRTC via PeerJS) par code de salle
window.Network = (function () {
  const PREFIX = 'valdoria-coop-';

  const net = {
    mode: 'solo', // 'solo' | 'host' | 'client'
    localPlayerNum: 1, // 1 = Hôte, 2 = Invité
    roomCode: '',
    status: 'offline', // 'offline' | 'connecting' | 'waiting' | 'connected' | 'error'
    statusText: 'Mode Solo',
    peer: null,
    conn: null,
    onStatusChange: null,
    onCommandReceived: null,
    onSnapshotReceived: null,
    onConnected: null,
    onDisconnected: null,
  };

  function emitStatus(status, text) {
    net.status = status;
    net.statusText = text;
    if (net.onStatusChange) net.onStatusChange(status, text);
  }

  function generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function normalizeCode(raw) {
    return String(raw || '')
      .toUpperCase()
      .replace(/^VALD-?/, '')
      .replace(/[^A-Z0-9]/g, '')
      .trim();
  }

  function disconnect() {
    if (net.conn) {
      try { net.conn.close(); } catch {}
      net.conn = null;
    }
    if (net.peer) {
      try { net.peer.destroy(); } catch {}
      net.peer = null;
    }
    net.mode = 'solo';
    net.localPlayerNum = 1;
    net.roomCode = '';
    emitStatus('offline', 'Mode Solo');
  }

  function checkPeerAvailable() {
    if (typeof window.Peer === 'undefined') {
      emitStatus('error', 'Connexion internet requise pour le multijoueur en ligne (PeerJS non chargé).');
      return false;
    }
    return true;
  }

  function hostRoom() {
    disconnect();
    if (!checkPeerAvailable()) return null;

    const code = generateCode();
    net.mode = 'host';
    net.localPlayerNum = 1;
    net.roomCode = code;
    emitStatus('connecting', 'Création de la salle en ligne...');

    const peer = new window.Peer(PREFIX + code, {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    net.peer = peer;

    peer.on('open', () => {
      emitStatus('waiting', `Salle créée ! Partage le code : ${code}`);
    });

    peer.on('connection', (conn) => {
      if (net.conn && net.conn.open) {
        conn.close();
        return;
      }
      net.conn = conn;
      wireConnection(conn);
    });

    peer.on('error', (err) => {
      emitStatus('error', `Erreur réseau : ${err.type || err.message}`);
    });

    return code;
  }

  function joinRoom(rawCode) {
    disconnect();
    if (!checkPeerAvailable()) return false;

    const code = normalizeCode(rawCode);
    if (code.length < 4) {
      emitStatus('error', 'Code de salle invalide (ex: K7P3M).');
      return false;
    }

    net.mode = 'client';
    net.localPlayerNum = 2;
    net.roomCode = code;
    emitStatus('connecting', `Connexion à la salle ${code}...`);

    const peer = new window.Peer({
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    net.peer = peer;

    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code, { reliable: true });
      net.conn = conn;
      wireConnection(conn);
    });

    peer.on('error', (err) => {
      const msg =
        err.type === 'peer-unavailable'
          ? `Aucune salle trouvée avec le code ${code}. Vérifie le code avec ton ami.`
          : `Erreur réseau : ${err.type || err.message}`;
      emitStatus('error', msg);
    });

    return true;
  }

  function wireConnection(conn) {
    conn.on('open', () => {
      emitStatus('connected', `Connecté en ligne • Salle ${net.roomCode}`);
      if (net.onConnected) net.onConnected();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'cmd' && net.mode === 'host' && net.onCommandReceived) {
        net.onCommandReceived(msg.cmd);
      } else if (msg.type === 'snap' && net.mode === 'client' && net.onSnapshotReceived) {
        net.onSnapshotReceived(msg.snap);
      }
    });

    conn.on('close', () => {
      emitStatus('error', 'Ton ami a quitté la partie.');
      if (net.onDisconnected) net.onDisconnected();
    });

    conn.on('error', () => {
      emitStatus('error', 'Connexion perdue avec ton ami.');
      if (net.onDisconnected) net.onDisconnected();
    });
  }

  function sendCommand(cmd) {
    if (net.conn && net.conn.open) {
      net.conn.send({ type: 'cmd', cmd });
    }
  }

  function sendSnapshot(snap) {
    if (net.conn && net.conn.open) {
      net.conn.send({ type: 'snap', snap });
    }
  }

  function isMultiplayer() {
    return net.mode === 'host' || net.mode === 'client';
  }

  return {
    net,
    hostRoom,
    joinRoom,
    disconnect,
    sendCommand,
    sendSnapshot,
    isMultiplayer,
    normalizeCode,
  };
})();
