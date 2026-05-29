/* ── Estado global ── */
const config = { numPremios: 0, numRifas: 0, numPorRifa: 0 };

const state = {
  screen: 'config',
  premioActual: 1,
  ganadores: [],
  sorteoFase: 'idle', // idle | spinning | rifa-stopped | done
  rifaGanadora: null,
  numeroGanador: null,
};

/* ── Referencias DOM ── */
const $ = id => document.getElementById(id);

const screens = {
  config:     $('screen-config'),
  sorteo:     $('screen-sorteo'),
  resultados: $('screen-resultados'),
};

/* ────────────────────────────────────────────
   CLASE REEL
   Muestra 3 números (prev / active / next).
   startSpin → giro libre a 60ms/tick
   triggerStop → desaceleración y aterrizaje en ganador
─────────────────────────────────────────── */
class Reel {
  constructor(stripEl) {
    this.strip = stripEl;
    this.maxNumber = 0;
    this.winner = null;
    this.timer = null;
    this.onDone = null;
    this.spinning = false;
  }

  _rand() {
    return Math.floor(Math.random() * this.maxNumber) + 1;
  }

  _wrap(n) {
    if (n < 1) return this.maxNumber;
    if (n > this.maxNumber) return 1;
    return n;
  }

  _setNumbers(prev, curr, next) {
    const items = this.strip.querySelectorAll('.reel-item');
    if (items.length < 3) return;
    items[0].textContent = prev;
    items[1].textContent = curr;
    items[2].textContent = next;
  }

  _buildDom() {
    this.strip.innerHTML = `
      <div class="reel-item"></div>
      <div class="reel-item active"></div>
      <div class="reel-item"></div>
    `;
  }

  startSpin(maxNumber, winner) {
    this.maxNumber = maxNumber;
    this.winner = winner;
    this.spinning = true;
    this._buildDom();

    const tick = () => {
      if (!this.spinning) return;
      const c = this._rand();
      this._setNumbers(this._wrap(c - 1), c, this._wrap(c + 1));
    };
    tick();
    this.timer = setInterval(tick, 60);
  }

  triggerStop() {
    this.spinning = false;
    clearInterval(this.timer);

    // Pasos de desaceleración: ms entre cada actualización
    const steps = [90, 130, 190, 270, 380, 520, 700, 900];
    let i = 0;

    const next = () => {
      const isLast = i >= steps.length;
      const curr = isLast ? this.winner : this._rand();
      this._setNumbers(this._wrap(curr - 1), curr, this._wrap(curr + 1));

      if (isLast) {
        // Destacar ganador
        const items = this.strip.querySelectorAll('.reel-item');
        items[1].style.transition = 'all 0.25s ease';
        if (this.onDone) this.onDone();
        return;
      }
      setTimeout(next, steps[i++]);
    };
    next();
  }

  reset() {
    clearInterval(this.timer);
    this.spinning = false;
    this.winner = null;
    this.onDone = null;
    this.strip.innerHTML = '<div class="reel-item placeholder">---</div>';
  }
}

/* ── Instancias globales ── */
let reelRifa, reelNumero;

/* ── Navegar entre pantallas ── */
function showScreen(name) {
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
  state.screen = name;
}

/* ─────────────────────────────────────────
   PANTALLA 1 — CONFIGURACIÓN
───────────────────────────────────────── */
function initConfig() {
  $('btn-comenzar').addEventListener('click', () => {
    const p = parseInt($('inp-premios').value);
    const r = parseInt($('inp-rifas').value);
    const n = parseInt($('inp-numeros').value);

    if (!p || !r || !n || p < 1 || r < 1 || n < 1) {
      $('config-error').classList.remove('hidden');
      return;
    }
    $('config-error').classList.add('hidden');

    config.numPremios = p;
    config.numRifas   = r;
    config.numPorRifa = n;

    state.premioActual  = 1;
    state.ganadores     = [];
    state.sorteoFase    = 'idle';
    state.rifaGanadora  = null;
    state.numeroGanador = null;

    showScreen('sorteo');
    initSorteo();
  });
}

/* ─────────────────────────────────────────
   PANTALLA 2 — SORTEO
───────────────────────────────────────── */
function initSorteo() {
  reelRifa   = new Reel($('reel-rifa-strip'));
  reelNumero = new Reel($('reel-numero-strip'));

  $('btn-accion').onclick  = handleAccion;
  $('btn-guardar').onclick = handleGuardar;
  $('btn-agua').onclick    = handleAgua;
  $('btn-ver-ganadores').onclick = showResultados;

  $('btn-ver-ganadores').classList.add('hidden');

  updateSorteoUI();
  setSorteoFase('idle');
}

function updateSorteoUI() {
  $('premio-num').textContent   = state.premioActual;
  $('premio-total').textContent = config.numPremios;

  const pct = ((state.premioActual - 1) / config.numPremios) * 100;
  $('progress-bar').style.width = pct + '%';

  renderGanadoresList();
}

function setSorteoFase(fase) {
  state.sorteoFase = fase;

  const btnAccion     = $('btn-accion');
  const btnResults    = $('btn-resultado-wrap');
  const resultPanel   = $('resultado-panel');
  const slotMachine   = document.querySelector('.slot-machine');

  // Ocultar todo por defecto
  btnResults.classList.add('hidden');
  resultPanel.classList.add('hidden');
  btnAccion.classList.remove('hidden');
  btnAccion.disabled = false;
  slotMachine.classList.remove('spinning');

  switch (fase) {
    case 'idle':
      btnAccion.textContent = '🎰 Iniciar Sorteo';
      break;

    case 'spinning':
      btnAccion.textContent = '⏹ Detener';
      slotMachine.classList.add('spinning');
      break;

    case 'rifa-stopped':
      btnAccion.textContent = '⏳ Sorteando número...';
      btnAccion.disabled = true;
      slotMachine.classList.add('spinning');
      break;

    case 'done':
      btnAccion.classList.add('hidden');
      $('resultado-rifa').textContent   = state.rifaGanadora;
      $('resultado-numero').textContent = state.numeroGanador;
      resultPanel.classList.remove('hidden');
      btnResults.classList.remove('hidden');
      break;
  }
}

function handleAccion() {
  if (state.sorteoFase === 'idle') {
    // Pre-seleccionar ganadores antes de girar
    state.rifaGanadora  = Math.floor(Math.random() * config.numRifas) + 1;
    state.numeroGanador = Math.floor(Math.random() * config.numPorRifa) + 1;

    reelRifa.startSpin(config.numRifas, state.rifaGanadora);
    reelNumero.startSpin(config.numPorRifa, state.numeroGanador);

    setSorteoFase('spinning');

  } else if (state.sorteoFase === 'spinning') {
    // Detener ruleta RIFA primero
    setSorteoFase('rifa-stopped');

    reelRifa.onDone = () => {
      // Esperar un momento y luego detener la ruleta NÚMERO
      setTimeout(() => {
        reelNumero.onDone = () => {
          setSorteoFase('done');
        };
        reelNumero.triggerStop();
      }, 700);
    };

    reelRifa.triggerStop();
  }
}

function handleGuardar() {
  state.ganadores.push({
    premio: state.premioActual,
    rifa:   state.rifaGanadora,
    numero: state.numeroGanador,
  });

  launchConfetti();

  state.premioActual++;
  state.rifaGanadora  = null;
  state.numeroGanador = null;

  reelRifa.reset();
  reelNumero.reset();

  $('btn-resultado-wrap').classList.add('hidden');
  $('resultado-panel').classList.add('hidden');

  if (state.premioActual > config.numPremios) {
    // Sorteo completo — NO llamar updateSorteoUI para no mostrar "Premio 4 de 3"
    $('progress-bar').style.width = '100%';
    renderGanadoresList();

    const btnAccion = $('btn-accion');
    btnAccion.classList.remove('hidden');
    btnAccion.disabled = true;
    btnAccion.textContent = '✅ Sorteo Completado';
    $('btn-ver-ganadores').classList.remove('hidden');
  } else {
    updateSorteoUI();
    setSorteoFase('idle');
  }
}

function handleAgua() {
  const overlay = $('agua-overlay');
  overlay.classList.remove('hidden');

  setTimeout(() => {
    overlay.classList.add('hidden');
    state.rifaGanadora  = null;
    state.numeroGanador = null;
    reelRifa.reset();
    reelNumero.reset();
    $('btn-resultado-wrap').classList.add('hidden');
    $('resultado-panel').classList.add('hidden');
    setSorteoFase('idle');
    updateSorteoUI();
  }, 1800);
}

function renderGanadoresList() {
  const list = $('ganadores-list');

  if (state.ganadores.length === 0) {
    list.innerHTML = '<p class="ganadores-empty">Aún no hay ganadores</p>';
    return;
  }

  list.innerHTML = state.ganadores.map(g => `
    <div class="ganador-item">
      <span class="ganador-num">P#${g.premio}</span>
      <span class="ganador-sep">·</span>
      <span class="ganador-data">R${g.rifa} Nº${g.numero}</span>
    </div>
  `).join('');
}

/* ─────────────────────────────────────────
   PANTALLA 3 — RESULTADOS
───────────────────────────────────────── */
function showResultados() {
  $('resultados-sub').textContent =
    `${config.numPremios} premio${config.numPremios !== 1 ? 's' : ''} · ` +
    `${config.numRifas} rifas · ${config.numPorRifa} números c/u`;

  const tbody = $('resultados-tbody');
  tbody.innerHTML = state.ganadores.map(g => `
    <tr>
      <td>Premio #${g.premio}</td>
      <td>${g.rifa}</td>
      <td>${g.numero}</td>
    </tr>
  `).join('');

  showScreen('resultados');

  $('btn-reiniciar').onclick = () => {
    $('inp-premios').value = '';
    $('inp-rifas').value   = '';
    $('inp-numeros').value = '';
    showScreen('config');
  };
}

/* ─────────────────────────────────────────
   CONFETTI
───────────────────────────────────────── */
const CONFETTI_COLORS = ['#ffd700','#ff6b6b','#4ecdc4','#7c3aed','#22c55e','#f97316','#60a5fa'];

function launchConfetti() {
  const container = $('confetti-container');

  for (let i = 0; i < 90; i++) {
    const el = document.createElement('div');
    el.className = 'confetti-piece';

    const size  = Math.random() * 10 + 5;
    const color = CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)];
    const left  = Math.random() * 100;
    const delay = Math.random() * 0.5;
    const dur   = Math.random() * 1.5 + 1.8;
    const shape = Math.random() > 0.5 ? '50%' : '2px';

    el.style.cssText = `
      left:${left}%;
      width:${size}px; height:${size}px;
      background:${color};
      border-radius:${shape};
      animation-duration:${dur}s;
      animation-delay:${delay}s;
    `;

    container.appendChild(el);
    setTimeout(() => el.remove(), (dur + delay + 0.3) * 1000);
  }
}

/* ── Bootstrap ── */
initConfig();
