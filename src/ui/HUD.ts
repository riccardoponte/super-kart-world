import { ITEM_INFO } from '../data/items';
import type { ItemKind } from '../core/types';
import type { Race } from '../core/Race';

function fmtTime(t: number): string {
  if (!isFinite(t) || t <= 0) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t * 1000) % 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function fmtSec(t: number): string {
  if (!isFinite(t) || t <= 0) return '--';
  return t.toFixed(3);
}

const ROLL_ICONS = ['🍄', '🍌', '🐢', '🎯', '🌀', '⭐', '⚡', '🚀', '📯', '💣', '🦑', '🪙', '🌟'];

export class HUD {
  root: HTMLElement;
  el: HTMLElement;
  private rankEl: HTMLElement;
  private rankWrap: HTMLElement;
  private rankTotalEl: HTMLElement;
  private lapEl: HTMLElement;
  private lapTextEl: HTMLElement;
  private timeEl: HTMLElement;
  private lapTimeEl: HTMLElement;
  private bestLapEl: HTMLElement;
  private coinsEl: HTMLElement;
  private itemMain: HTMLElement;
  private itemSub: HTMLElement;
  private balloonsEl: HTMLElement;
  private ttEl: HTMLElement;
  private countdownEl: HTMLElement;
  private messageEl: HTMLElement;
  private wrongWayEl: HTMLElement;
  private dangerEl: HTMLElement;
  private inkEl: HTMLElement;
  private flashEl: HTMLElement;
  private boostEl: HTMLElement;
  private speedLinesEl: HTMLElement;
  private lookBackEl: HTMLElement;
  private speedo: HTMLCanvasElement;
  private speedoCtx: CanvasRenderingContext2D;
  private minimap: HTMLCanvasElement;
  private minimapCtx: CanvasRenderingContext2D;
  private speedNumEl: HTMLElement;
  private driftFill: HTMLElement;
  private hintEl: HTMLElement;
  private modeEl: HTMLElement;
  private msgTimer = 0;
  private lastRank = 0;
  private lastItemIcon = '';
  private mapPts: { x: number; y: number }[] = [];
  private mapMinX = 0; private mapMaxX = 1; private mapMinZ = 0; private mapMaxZ = 1;
  private mapTrackId = '';
  private lastSpeed = -1;
  private mapBg: HTMLCanvasElement | null = null;
  private label = '';
  private coinsNumEl!: HTMLElement;
  private coinsSubEl!: HTMLElement;
  private itemIconEl!: HTMLElement;
  private itemCountEl!: HTMLElement;
  private subIconEl!: HTMLElement;
  private hudFrame = 0;
  private lastCoinsNum = '';
  private lastCoinsSub = '';
  private lastLapTxt = '';
  private lastModeTxt = '';
  private lastPosClass = '';
  private lastItemCount = '';
  private lastItemColor = '';
  private lastSubIcon = '';
  private lastSubOp = '';
  private lastBalloonsTxt = '';
  private lastTtTxt = '';

  constructor(root: HTMLElement, index = 0) {
    this.root = root;
    const el = document.createElement('div');
    el.className = 'hud hidden';
    el.id = index === 0 ? 'hud' : `hud-${index}`;
    el.dataset.hud = String(index);
    el.innerHTML = `
        <div class="mk-items-wrap">
          <div class="hud-items mk-items">
            <div class="item-slot hud-item-main mk-item-ring"><span class="item-icon"></span><span class="item-count"></span></div>
            <div class="item-slot item-sub hud-item-sub mk-item-ring sub"><span class="item-icon"></span></div>
          </div>
          <div class="hud-balloons hidden"></div>
          <div class="hud-tt hud-tt-box hidden"></div>
        </div>
        <div class="hud-top-center">
          <div class="hud-countdown"></div>
          <div class="hud-message"></div>
          <div class="hud-wrongway hidden">⚠ SENSO SBAGLIATO! ⚠</div>
          <div class="hud-mode"></div>
        </div>
        <div class="hud-corner hud-top-right">
          <div class="hud-time">00:00.000</div>
          <div class="hud-lapinfo"><span>Giro: <b class="hud-laptime">--</b></span><span>Miglior: <b class="hud-bestlap">--</b></span></div>
        </div>
        <div class="hud-bottom-left">
          <div class="hud-pos mk-pos"><span class="hud-rank" data-rank="1°">1°</span><span class="hud-pos-total hud-rank-total">/12</span></div>
          <div class="mk-stat-pills">
            <div class="hud-lap mk-chip"><span class="mk-flag"></span><span class="hud-lap-text">GIRO 1/3</span></div>
            <div class="hud-coins mk-chip"><i class="mk-coin"></i><b>00</b><span class="mk-chip-sub">/10</span></div>
          </div>
        </div>
        <div class="hud-bottom-right">
          <div class="speedo-wrap">
            <canvas class="hud-speedo" width="180" height="180"></canvas>
            <div class="speednum hud-speednum">0<span>km/h</span></div>
          </div>
          <div class="driftbar"><div class="driftfill hud-driftfill"></div></div>
          <canvas class="hud-minimap" width="240" height="200"></canvas>
        </div>
        <div class="hud-danger hidden">⚠</div>
        <div class="hud-speedlines"></div>
        <div class="hud-lookback">🔭 RETROVISORE</div>
        <div class="hud-ink"></div>
        <div class="hud-flash"></div>
        <div class="hud-boostfx"></div>
        <div class="hud-hint">W/↑ Acceleratore · A/D Sterzo · SPAZIO Salto/Drift · E Oggetto (tieni premuto per scia) · C Retrovisore · R Reset · P Pausa · M Audio</div>
    `;
    root.appendChild(el);
    this.el = el;
    const q = (sel: string): HTMLElement => el.querySelector(sel) as HTMLElement;
    this.rankEl = q('.hud-rank');
    this.rankWrap = q('.hud-pos');
    this.rankTotalEl = q('.hud-rank-total');
    this.lapEl = q('.hud-lap');
    this.lapTextEl = q('.hud-lap-text');
    this.timeEl = q('.hud-time');
    this.lapTimeEl = q('.hud-laptime');
    this.bestLapEl = q('.hud-bestlap');
    this.coinsEl = q('.hud-coins');
    this.itemMain = q('.hud-item-main');
    this.itemSub = q('.hud-item-sub');
    this.balloonsEl = q('.hud-balloons');
    this.ttEl = q('.hud-tt-box');
    this.countdownEl = q('.hud-countdown');
    this.messageEl = q('.hud-message');
    this.wrongWayEl = q('.hud-wrongway');
    this.dangerEl = q('.hud-danger');
    this.inkEl = q('.hud-ink');
    this.flashEl = q('.hud-flash');
    this.boostEl = q('.hud-boostfx');
    this.speedLinesEl = q('.hud-speedlines');
    this.lookBackEl = q('.hud-lookback');
    this.speedo = q('.hud-speedo') as HTMLCanvasElement;
    this.speedoCtx = this.speedo.getContext('2d')!;
    this.minimap = q('.hud-minimap') as HTMLCanvasElement;
    this.minimapCtx = this.minimap.getContext('2d')!;
    this.speedNumEl = q('.hud-speednum');
    this.driftFill = q('.hud-driftfill');
    this.hintEl = q('.hud-hint');
    this.modeEl = q('.hud-mode');
    this.coinsNumEl = this.coinsEl.querySelector('b') as HTMLElement;
    this.coinsSubEl = this.coinsEl.querySelector('.mk-chip-sub') as HTMLElement;
    this.itemIconEl = this.itemMain.querySelector('.item-icon') as HTMLElement;
    this.itemCountEl = this.itemMain.querySelector('.item-count') as HTMLElement;
    this.subIconEl = this.itemSub.querySelector('.item-icon') as HTMLElement;
  }

  setLabel(text: string): void {
    this.label = text;
  }

  private hudEl(): HTMLElement {
    return this.el;
  }

  show(): void {
    this.hudEl().classList.remove('hidden');
    this.lastRank = 0;
    this.lastItemIcon = '';
    this.msgTimer = 0;
    this.messageEl.classList.remove('show');
    this.countdownEl.classList.remove('show');
    this.inkEl.style.opacity = '0';
    this.flashEl.classList.remove('active');
    this.mapTrackId = '';
    this.hintEl.classList.remove('fade');
    window.setTimeout(() => this.hintEl.classList.add('fade'), 9000);
  }

  hide(): void {
    this.hudEl().classList.add('hidden');
  }

  setCountdown(text: string | null): void {
    if (!text) {
      this.countdownEl.classList.remove('show');
      return;
    }
    this.countdownEl.textContent = text;
    this.countdownEl.classList.remove('show');
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('show');
    this.countdownEl.classList.toggle('go', text.startsWith('VIA'));
  }

  showMessage(text: string, color = '#ffffff', duration = 1.2): void {
    this.messageEl.textContent = text;
    this.messageEl.style.color = color;
    this.messageEl.classList.remove('show');
    void this.messageEl.offsetWidth;
    this.messageEl.classList.add('show');
    this.msgTimer = duration;
  }

  onPlayerHit(): void {
    this.flashEl.classList.remove('active');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('active');
  }

  update(race: Race, dt: number, localIndex = 0): void {
    const p = race.localHumans[localIndex] ?? race.player;
    const mode = race.mode;
    // posizione
    const rank = p.rank;
    if (rank !== this.lastRank) {
      const rankTxt = `${rank}°`;
      this.rankEl.textContent = rankTxt;
      this.rankEl.dataset.rank = rankTxt;
      this.rankTotalEl.textContent = `/ ${race.karts.length}`;
      const posCls = rank === 1 ? 'pos-1' : rank === 2 ? 'pos-2' : rank === 3 ? 'pos-3' : rank > 4 ? 'pos-bad' : 'pos-mid';
      if (posCls !== this.lastPosClass) {
        this.rankWrap.classList.remove('pos-1', 'pos-2', 'pos-3', 'pos-mid', 'pos-bad');
        this.rankWrap.classList.add(posCls);
        this.lastPosClass = posCls;
      }
      if (this.lastRank !== 0) {
        this.rankWrap.classList.remove('pop');
        void this.rankWrap.offsetWidth;
        this.rankWrap.classList.add('pop');
        if (rank < this.lastRank) {
          this.rankWrap.classList.add('up');
          window.setTimeout(() => this.rankWrap.classList.remove('up'), 500);
        }
      }
      this.lastRank = rank;
    }

    // giro / modalità
    let lapTxt: string;
    if (mode === 'battle') lapTxt = 'BATTAGLIA';
    else if (mode === 'freeroam') lapTxt = 'FREE ROAM';
    else if (mode === 'timetrial') lapTxt = `TEMPO · Giro ${Math.max(1, (p.started ? p.lap : 0) + 1)}/${race.laps}`;
    else {
      const ld = race.getLapDisplay(p);
      lapTxt = `GIRO ${ld.current}/${ld.total}`;
    }
    if (lapTxt !== this.lastLapTxt) {
      this.lapTextEl.textContent = lapTxt;
      this.lastLapTxt = lapTxt;
    }
    if (this.label !== this.lastModeTxt) {
      this.modeEl.textContent = this.label;
      this.lastModeTxt = this.label;
    }

    // tempi
    this.timeEl.textContent = fmtTime(race.raceTime);
    const curLap = p.started ? Math.max(0, race.raceTime - p.lapStart) : 0;
    this.lapTimeEl.textContent = p.finished ? fmtSec(p.bestLap) : fmtSec(curLap);
    const best = p.bestLap < Infinity ? p.bestLap : (mode === 'timetrial' ? race.ttBestLapStored : 0);
    this.bestLapEl.textContent = fmtSec(best);

    // monete
    const coinNum = mode === 'freeroam' ? String(race.collected) : String(p.coins).padStart(2, '0');
    if (coinNum !== this.lastCoinsNum) {
      this.coinsNumEl.textContent = coinNum;
      this.lastCoinsNum = coinNum;
    }
    const coinSub = mode === 'freeroam' ? 'raccolte' : `/10 · +${p.coins}%`;
    if (coinSub !== this.lastCoinsSub) {
      this.coinsSubEl.textContent = coinSub;
      this.lastCoinsSub = coinSub;
    }

    // oggetto
    let icon = '';
    let count = '';
    let rolling = false;
    if (p.roulette > 0) {
      rolling = true;
      icon = ROLL_ICONS[Math.floor(performance.now() / 55) % ROLL_ICONS.length];
    } else if (p.item) {
      const info = ITEM_INFO[p.item.kind];
      icon = info.icon;
      count = p.item.count > 1 ? `x${p.item.count}` : '';
    }
    if (icon !== this.lastItemIcon) this.itemIconEl.textContent = icon;
    if (count !== this.lastItemCount) {
      this.itemCountEl.textContent = count;
      this.lastItemCount = count;
    }
    this.itemMain.classList.toggle('rolling', rolling);
    this.itemMain.classList.toggle('has-item', icon !== '' && !rolling);
    this.itemMain.classList.toggle('empty', icon === '');
    this.itemMain.classList.toggle('trailing', p.trailing);
    const subHas = !!(p.item && p.item.count > 1) || p.golden > 0;
    this.itemSub.classList.toggle('has-item', subHas);
    const itemColor = p.item && p.roulette <= 0 ? ITEM_INFO[p.item.kind].color : '';
    if (itemColor !== this.lastItemColor) {
      this.itemMain.style.borderColor = itemColor;
      this.lastItemColor = itemColor;
      if (p.item && p.roulette <= 0) this.itemMain.title = ITEM_INFO[p.item.kind].name;
    }
    const subIcon = p.item && p.item.count > 1 ? ITEM_INFO[p.item.kind].icon : p.golden > 0 ? '⏱' : '';
    if (subIcon !== this.lastSubIcon) {
      this.subIconEl.textContent = subIcon;
      this.lastSubIcon = subIcon;
    }
    const subOp = subIcon ? '0.95' : '0.45';
    if (subOp !== this.lastSubOp) {
      this.itemSub.style.opacity = subOp;
      this.lastSubOp = subOp;
    }
    this.lastItemIcon = icon;

    // palloncini
    if (mode === 'battle') {
      this.balloonsEl.classList.remove('hidden');
      let s = '';
      for (let i = 0; i < 3; i++) s += `<span class="${i < p.balloons ? 'on' : 'off'}">🎈</span>`;
      if (s !== this.lastBalloonsTxt) {
        this.balloonsEl.innerHTML = s;
        this.lastBalloonsTxt = s;
      }
    } else {
      this.balloonsEl.classList.add('hidden');
    }

    // time trial info
    if (mode === 'timetrial') {
      this.ttEl.classList.remove('hidden');
      const ghostT = race.ttStoredBest;
      const ttTxt = `${ghostT > 0 ? fmtTime(ghostT) : 'nessuno'}`;
      if (ttTxt !== this.lastTtTxt) {
        this.ttEl.innerHTML = `👻 Fantasma: <b>${ttTxt}</b>`;
        this.lastTtTxt = ttTxt;
      }
    } else {
      this.ttEl.classList.add('hidden');
    }

    this.wrongWayEl.classList.toggle('hidden', !p.wrongWay);

    // pericolo
    const danger = race.getDangerLevel(p);
    if (danger > 0 && !p.finished) {
      this.dangerEl.classList.remove('hidden');
      this.dangerEl.classList.toggle('blue', danger >= 2);
      this.dangerEl.textContent = danger >= 2 ? '🌀 GUSCIO SPINOSO IN ARRIVO!' : '⚠ GUSCIO IN ARRIVO! ⚠';
    } else {
      this.dangerEl.classList.add('hidden');
    }

    // inchiostro
    const inkOpacity = Math.min(1, p.ink / 1.2);
    this.inkEl.style.opacity = String(inkOpacity);
    this.inkEl.classList.toggle('active', inkOpacity > 0.02);

    // boost fx + linee di velocità cinetiche
    const boosting = p.boost > 0 || p.star > 0 || p.bulletActive;
    this.boostEl.classList.toggle('active', boosting);
    const speedRatio = Math.min(1.4, Math.abs(p.speed) / Math.max(1, p.topSpeed));
    this.speedLinesEl.classList.toggle('active', boosting || speedRatio > 1.02);
    this.speedLinesEl.classList.toggle('boost', boosting);

    // specchietto retrovisore
    this.lookBackEl.classList.toggle('active', race.isLookingBack(p));

    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.messageEl.classList.remove('show');
    }

    this.hudFrame++;
    this.drawSpeedo(p.speedKmh, Math.abs(p.speed) / p.topSpeed, p.drifting.active, p.drifting.charge, p.drifting.level, boosting);
    // minimappa a 30 Hz: meta' del lavoro CPU senza perdita visibile
    if (this.hudFrame % 2 === 0) this.drawMinimap(race, p);
  }

  private drawSpeedo(kmh: number, ratio: number, drifting: boolean, charge: number, level: number, boosting: boolean): void {
    const c = this.speedoCtx;
    const W = 180, H = 180;
    c.clearRect(0, 0, W, H);
    const cx = 90, cy = 96, R = 70;
    const start = Math.PI * 0.78;
    const end = Math.PI * 2.22;
    c.lineCap = 'round';
    c.lineWidth = 13;
    c.strokeStyle = 'rgba(10,12,30,0.65)';
    c.beginPath();
    c.arc(cx, cy, R, start, end);
    c.stroke();
    const clamped = Math.max(0, Math.min(1.3, ratio));
    const grad = c.createLinearGradient(0, 0, W, H);
    if (boosting) {
      grad.addColorStop(0, '#ffd93b');
      grad.addColorStop(1, '#ff5a2a');
    } else {
      grad.addColorStop(0, '#35e0ff');
      grad.addColorStop(1, '#7a5bff');
    }
    c.strokeStyle = grad;
    c.beginPath();
    c.arc(cx, cy, R, start, start + (end - start) * Math.min(1, clamped));
    c.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = start + ((end - start) * i) / 10;
      const r1 = R - 12, r2 = R - 5;
      c.strokeStyle = i % 5 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.35)';
      c.lineWidth = i % 5 === 0 ? 3 : 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      c.stroke();
    }
    const a = start + (end - start) * Math.min(1, clamped);
    c.strokeStyle = boosting ? '#ffd93b' : '#ffffff';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(cx - Math.cos(a) * 12, cy - Math.sin(a) * 12);
    c.lineTo(cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18));
    c.stroke();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(cx, cy, 7, 0, Math.PI * 2);
    c.fill();

    const kmhInt = Math.round(kmh);
    if (kmhInt !== this.lastSpeed) {
      this.lastSpeed = kmhInt;
      this.speedNumEl.innerHTML = `${kmhInt}<span>km/h</span>`;
    }

    if (drifting) {
      const pct = Math.max(0, Math.min(1, charge / 3.5)) * 100;
      this.driftFill.style.width = pct + '%';
      this.driftFill.style.background = level === 0 ? 'linear-gradient(90deg,#ffffff,#bcd8ff)' : level === 1 ? 'linear-gradient(90deg,#35e0ff,#4fd8ff)' : level === 2 ? 'linear-gradient(90deg,#ffb03a,#ff7a2a)' : 'linear-gradient(90deg,#c45bff,#ff4fd8)';
    } else {
      this.driftFill.style.width = '0%';
    }
  }

  private prepareMinimap(race: Race): void {
    const track = race.track;
    if (this.mapTrackId === track.def.id + (track.mirror ? 'm' : '')) return;
    this.mapTrackId = track.def.id + (track.mirror ? 'm' : '');
    const step = Math.max(1, Math.floor(track.pts.length / 160));
    const pts: { x: number; y: number }[] = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < track.pts.length; i += step) {
      const p = track.pts[i];
      pts.push({ x: p.x, y: p.z });
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    this.mapPts = pts;
    this.mapMinX = minX; this.mapMaxX = maxX; this.mapMinZ = minZ; this.mapMaxZ = maxZ;
    const c = document.createElement('canvas');
    c.width = this.minimap.width;
    c.height = this.minimap.height;
    const ctx = c.getContext('2d')!;
    const mapPt = (p: { x: number; y: number }): { x: number; y: number } => this.toMap(p, c.width, c.height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    this.mapPts.forEach((pt, i) => {
      const m = mapPt(pt);
      if (i === 0) ctx.moveTo(m.x, m.y);
      else ctx.lineTo(m.x, m.y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = track.def.theme === 'arena' ? 20 : 11;
    ctx.stroke();
    ctx.strokeStyle = track.def.theme === 'rainbow' ? '#ff7fe0' : track.def.theme === 'beach' ? '#ffe6a0' : track.def.theme === 'castle' ? '#ff7a4a' : '#e8f4ff';
    ctx.lineWidth = track.def.theme === 'arena' ? 14 : 6;
    ctx.stroke();
    if (track.def.theme !== 'arena') {
      const s0 = this.toMap({ x: track.pts[0].x, y: track.pts[0].z }, c.width, c.height);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(s0.x, s0.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    this.mapBg = c;
  }

  private toMap(p: { x: number; y: number }, w: number, h: number): { x: number; y: number } {
    const pad = 14;
    const spanX = Math.max(1, this.mapMaxX - this.mapMinX);
    const spanZ = Math.max(1, this.mapMaxZ - this.mapMinZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const ox = (w - spanX * scale) / 2;
    const oy = (h - spanZ * scale) / 2;
    return { x: ox + (p.x - this.mapMinX) * scale, y: oy + (p.y - this.mapMinZ) * scale };
  }

  private drawMinimap(race: Race, me: { x?: number; pos: { x: number; z: number }; yaw: number; mapColor: string } & object): void {
    this.prepareMinimap(race);
    const c = this.minimapCtx;
    const W = this.minimap.width, H = this.minimap.height;
    c.clearRect(0, 0, W, H);
    if (this.mapBg) c.drawImage(this.mapBg, 0, 0);
    const sorted = [...race.karts].sort((a, b) => ((a === me ? 1 : 0) - (b === me ? 1 : 0)));
    for (const k of sorted) {
      if (k.eliminated) continue;
      const m = this.toMap({ x: k.pos.x, y: k.pos.z }, W, H);
      const isMe = k === me;
      const r = isMe ? 8.5 : 6.2;
      // icona pilota: badge circolare colorato con iniziale
      c.beginPath();
      c.arc(m.x, m.y, r + (isMe ? 2.6 : 1.8), 0, Math.PI * 2);
      c.fillStyle = isMe ? '#ffffff' : 'rgba(8, 10, 24, 0.9)';
      c.fill();
      c.beginPath();
      c.arc(m.x, m.y, r, 0, Math.PI * 2);
      c.fillStyle = k.mapColor || '#4fd8ff';
      c.fill();
      c.lineWidth = isMe ? 2 : 1.2;
      c.strokeStyle = isMe ? '#ffe066' : 'rgba(255,255,255,0.85)';
      c.beginPath();
      c.arc(m.x, m.y, r, 0, Math.PI * 2);
      c.stroke();
      const initial = (k.name || '?').trim().charAt(0).toUpperCase() || '?';
      c.fillStyle = '#ffffff';
      c.font = `900 ${isMe ? 10 : 8}px 'Arial Black', Arial, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.strokeStyle = 'rgba(0,0,0,0.85)';
      c.lineWidth = 2.4;
      c.strokeText(initial, m.x, m.y + 0.5);
      c.fillText(initial, m.x, m.y + 0.5);
      if (isMe) {
        // freccia direzione del giocatore
        c.beginPath();
        c.moveTo(m.x, m.y);
        c.lineTo(m.x + Math.sin(k.yaw) * (r + 8), m.y + Math.cos(k.yaw) * (r + 8));
        c.strokeStyle = '#ffe066';
        c.lineWidth = 3;
        c.lineCap = 'round';
        c.stroke();
      }
    }
    c.textAlign = 'start';
    c.textBaseline = 'alphabetic';
  }
}

export type { ItemKind };
