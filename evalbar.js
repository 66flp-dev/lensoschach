// LensoSchach – Bewertungsleiste (Abschnitt 9): Kräfteverhältnis als Balken mit Zahlenwert
// Füllung nach Gewinnwahrscheinlichkeit, Zahl in Bauerneinheiten mit einer Nachkommastelle (Sicht Weiß).
import { winPct, fmtEval, evalWords } from './analysis.js';

export class EvalBar {
  constructor(el) {
    this.el = el;
    el.classList.add('evalbar');
    el.setAttribute('role', 'img');
    el.innerHTML = '<span class="fill"></span><span class="mid"></span><span class="num"></span>';
    this.fill = el.querySelector('.fill'); this.num = el.querySelector('.num');
    this.set(null);
  }
  // v: Wert aus Sicht von Weiß (Zentibauern oder Mattwert), null = unbekannt
  set(v, { orientation = 'w', pending = false } = {}) {
    const el = this.el;
    el.classList.toggle('flipped', orientation === 'b');
    el.classList.toggle('pending', pending);
    if (v === null || v === undefined) {
      this.fill.style.height = '50%';
      this.num.textContent = '…'; this.num.className = 'num at-white on-light';
      el.setAttribute('aria-label', 'Bewertung wird berechnet');
      el.title = 'Bewertung wird berechnet';
      return;
    }
    this.fill.style.height = `${winPct(v)}%`;
    const whiteAhead = v >= 0;
    this.num.textContent = fmtEval(v);
    this.num.className = `num ${whiteAhead ? 'at-white on-light' : 'at-black on-dark'}`;
    const words = evalWords(v);
    el.setAttribute('aria-label', `Bewertung ${fmtEval(v)}: ${words}`);
    el.title = `${fmtEval(v)} – ${words}`;
  }
}
