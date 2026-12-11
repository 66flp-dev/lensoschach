// LensoSchach – Begriffslexikon (F280) und Kurzerklärungen für Fachbegriffe (Abschnitt 9, „Sprache“)
// Fachbegriffe in Lektionen, Kompendium, Trainer- und Auswertungstexten erhalten beim Überfahren oder Antippen eine
// Kurzerklärung; je Textblock wird nur das erste Vorkommen eines Begriffs markiert. Die Lexikonseite listet alle Begriffe
// mit Suche und Verweis auf die passende Lektion.
// forms: Schreibweisen, die im Text erkannt werden (ganze Wörter, Groß- und Kleinschreibung wie angegeben).
export const GLOSSARY = [
  { id: 'abzug', term: 'Abzugsangriff', forms: ['Abzugsangriff', 'Abzugsangriffe', 'Abzugsschach'], lesson: 'a-abzug',
    text: 'Eine Figur zieht weg und gibt dadurch die Linie einer dahinterstehenden eigenen Figur frei, die nun angreift. Ist der Angriff ein Schach, heißt er Abzugsschach.' },
  { id: 'doppelschach', term: 'Doppelschach', forms: ['Doppelschach'], lesson: 'a-abzug',
    text: 'Schach durch zwei Figuren zugleich. Beide Angriffe lassen sich nicht auf einmal abwehren, der König muss ziehen.' },
  { id: 'gabel', term: 'Gabel', forms: ['Gabel', 'Gabeln', 'Bauerngabel', 'Springergabel'], lesson: 'a-gabel',
    text: 'Eine Figur greift zwei oder mehr gegnerische Figuren gleichzeitig an; meist kann nur eine gerettet werden.' },
  { id: 'doppelangriff', term: 'Doppelangriff', forms: ['Doppelangriff', 'Doppelangriffe'], lesson: 'a-doppelangriff',
    text: 'Ein Zug, der zwei Ziele zugleich angreift, etwa zwei Figuren oder eine Figur und ein Mattfeld.' },
  { id: 'fesselung', term: 'Fesselung', forms: ['Fesselung', 'Fesselungen', 'gefesselt'], lesson: 'a-fesselung',
    text: 'Eine Figur kann nicht oder nur mit Verlust ziehen, weil sonst eine wertvollere Figur dahinter angegriffen wäre. Steht dahinter der König, darf sie gar nicht ziehen (absolute Fesselung).' },
  { id: 'spiess', term: 'Spieß', forms: ['Spieß', 'Spieße'], lesson: 'a-spiess',
    text: 'Angriff auf eine wertvolle Figur, die beim Ausweichen eine dahinterstehende Figur preisgibt – die umgekehrte Fesselung.' },
  { id: 'zwischenzug', term: 'Zwischenzug', forms: ['Zwischenzug', 'Zwischenzüge'], lesson: 'b-zwischenzug',
    text: 'Statt der erwarteten Antwort, etwa des Zurückschlagens, zuerst ein Zug mit stärkerer Drohung, oft ein Schach.' },
  { id: 'ablenkung', term: 'Ablenkung', forms: ['Ablenkung'], lesson: 'b-ablenkung',
    text: 'Eine verteidigende Figur wird von ihrer Aufgabe weggelockt, meist durch ein Opfer.' },
  { id: 'hinlenkung', term: 'Hinlenkung', forms: ['Hinlenkung'], lesson: 'b-hinlenkung',
    text: 'Eine gegnerische Figur, oft der König, wird auf ein Feld gezwungen, auf dem eine Taktik funktioniert.' },
  { id: 'ueberlastung', term: 'Überlastung', forms: ['Überlastung', 'überlastet'], lesson: 'b-ueberlastung',
    text: 'Eine Figur muss zwei Aufgaben zugleich erfüllen und kann nur eine davon erledigen.' },
  { id: 'raeumung', term: 'Räumung', forms: ['Räumung'], lesson: 'b-raeumung',
    text: 'Eine eigene Figur macht ein Feld oder eine Linie frei, damit eine andere Figur sie nutzen kann.' },
  { id: 'verstellung', term: 'Verstellung', forms: ['Verstellung'], lesson: 'b-verstellung',
    text: 'Eine Figur wird zwischen eine gegnerische Figur und das Feld gestellt, das diese verteidigt; die Verbindung reißt ab.' },
  { id: 'roentgen', term: 'Röntgenangriff', forms: ['Röntgenangriff', 'Röntgen-Angriff'], lesson: 'b-roentgen',
    text: 'Eine Langschrittfigur wirkt durch eine andere Figur hindurch auf ein Feld dahinter, etwa ein Turm, der hinter dem gegnerischen Turm noch die Reihe deckt.' },
  { id: 'grundreihenmatt', term: 'Grundreihenmatt', forms: ['Grundreihenmatt'], lesson: 'b-grundreihe',
    text: 'Matt auf der eigenen Grundreihe, weil die eigenen Bauern dem König den Fluchtweg versperren.' },
  { id: 'erstickt', term: 'Ersticktes Matt', forms: ['ersticktes Matt', 'Ersticktes Matt', 'erstickte Matt'], lesson: 'a-mattbilder',
    text: 'Matt durch einen Springer, während der König von eigenen Figuren eingeschlossen ist.' },
  { id: 'patt', term: 'Patt', forms: ['Patt'], lesson: 'a-matt-dame',
    text: 'Die Seite am Zug hat keinen legalen Zug und steht nicht im Schach. Die Partie endet remis.' },
  { id: 'remis', term: 'Remis', forms: ['Remis'],
    text: 'Unentschieden, je ein halber Punkt – etwa durch Patt, Einigung, dreifache Stellungswiederholung, die 50-Züge-Regel oder ungenügendes Material.' },
  { id: 'wiederholung', term: 'Dreifache Stellungswiederholung', forms: ['dreifache Stellungswiederholung', 'Dreifache Stellungswiederholung'],
    text: 'Entsteht dieselbe Stellung zum dritten Mal mit derselben Seite am Zug und denselben Zugmöglichkeiten, kann Remis reklamiert werden. LensoSchach stellt es automatisch fest.' },
  { id: 'fuenfzig', term: '50-Züge-Regel', forms: ['50-Züge-Regel'],
    text: 'Ziehen beide Seiten 50 Züge lang ohne Bauernzug und ohne Schlagen, kann Remis reklamiert werden. LensoSchach stellt es automatisch fest.' },
  { id: 'rochade', term: 'Rochade', forms: ['Rochade', 'rochiert', 'rochieren'],
    text: 'Doppelzug von König und Turm: Der König zieht zwei Felder Richtung Turm, der Turm springt über ihn. Nicht erlaubt, wenn König oder Turm schon gezogen haben, Felder dazwischen besetzt sind, der König im Schach steht oder über ein angegriffenes Feld ziehen oder dort landen würde.' },
  { id: 'enpassant', term: 'En passant', forms: ['en passant', 'En passant'],
    text: 'Zieht ein Bauer zwei Felder vor und landet neben einem gegnerischen Bauern, darf dieser ihn im unmittelbar folgenden Zug schlagen, als wäre er nur ein Feld gezogen.' },
  { id: 'umwandlung', term: 'Umwandlung', forms: ['Umwandlung', 'Unterverwandlung'],
    text: 'Ein Bauer, der die letzte Reihe erreicht, wird zu Dame, Turm, Läufer oder Springer seiner Farbe. Eine andere Figur als die Dame zu wählen heißt Unterverwandlung.' },
  { id: 'opposition', term: 'Opposition', forms: ['Opposition'], lesson: 'a-opposition',
    text: 'Die Könige stehen sich mit einem Feld Abstand gegenüber. Wer nicht am Zug ist, hat die Opposition und zwingt den anderen König zum Ausweichen.' },
  { id: 'quadrat', term: 'Quadratregel', forms: ['Quadratregel'], lesson: 'a-quadrat',
    text: 'Faustregel im Bauernendspiel: Erreicht der König das Quadrat zwischen Bauer und Umwandlungsfeld, holt er den Bauern ein.' },
  { id: 'zugzwang', term: 'Zugzwang', forms: ['Zugzwang'], lesson: 'e-zugzwang',
    text: 'Jeder mögliche Zug verschlechtert die eigene Stellung – am liebsten würde man aussetzen.' },
  { id: 'dreieck', term: 'Dreiecksmanöver', forms: ['Dreiecksmanöver'], lesson: 'e-zugzwang',
    text: 'Der König kehrt in drei Zügen über ein Dreieck auf sein Feld zurück und gibt so dem Gegner den Zug – ein Mittel, um Zugzwang herzustellen.' },
  { id: 'reservetempo', term: 'Reservetempo', forms: ['Reservetempo', 'Reservetempi'], lesson: 'e-zugzwang',
    text: 'Ein verfügbarer Wartezug, meist ein Bauernzug, mit dem man im Kampf um den Zugzwang den Zug weitergeben kann.' },
  { id: 'lucena', term: 'Lucena-Stellung', forms: ['Lucena-Stellung'], lesson: 'e-lucena',
    text: 'Gewinnstellung im Endspiel Turm und Bauer gegen Turm: Der Bauer steht auf der 7. Reihe, der eigene König davor, der gegnerische König ist abgeschnitten. Gewonnen wird mit dem Brückenbau.' },
  { id: 'philidor', term: 'Philidor-Stellung', forms: ['Philidor-Stellung'], lesson: 'e-philidor',
    text: 'Remis-Verteidigung im Endspiel Turm und Bauer gegen Turm: Der verteidigende König steht vor dem Bauern, der Turm hält die 6. Reihe aus Sicht des Angreifers und sperrt so dessen König aus. Zieht der Bauer auf diese Reihe, geht der Turm auf die Grundreihe des Angreifers und gibt von hinten Schach.' },
  { id: 'vancura', term: 'Vančura-Stellung', forms: ['Vančura-Stellung'], lesson: 'e-vancura',
    text: 'Remis-Verteidigung gegen Turm und Randbauer: Der verteidigende Turm greift den Bauern von der Seite an und gibt Schachs von der Seite.' },
  { id: 'bruecke', term: 'Brückenbau', forms: ['Brückenbau'], lesson: 'e-lucena',
    text: 'Gewinntechnik der Lucena-Stellung: Der Turm stellt sich auf der 4. Reihe auf und blockt später die Schachs gegen den eigenen König ab.' },
  { id: 'festung', term: 'Festung', forms: ['Festung', 'Festungen'], lesson: 'e-festungen',
    text: 'Eine Verteidigungsstellung, die der Gegner trotz Materialvorteil nicht durchbrechen kann.' },
  { id: 'freibauer', term: 'Freibauer', forms: ['Freibauer', 'Freibauern'], lesson: 'c-freibauer',
    text: 'Ein Bauer, den kein gegnerischer Bauer auf seiner Linie oder den Nachbarlinien mehr aufhalten kann.' },
  { id: 'isolani', term: 'Isolani', forms: ['Isolani', 'isolierter Bauer', 'isolierte Bauer', 'isolierter Damenbauer', 'isolierte Damenbauer'], lesson: 'c-bauernschwaechen',
    text: 'Ein Bauer ohne eigene Bauern auf den Nachbarlinien. Er kann nur von Figuren gedeckt werden; das Feld vor ihm ist ein guter Blockadeplatz.' },
  { id: 'doppelbauer', term: 'Doppelbauer', forms: ['Doppelbauer', 'Doppelbauern'], lesson: 'c-bauernschwaechen',
    text: 'Zwei Bauern derselben Farbe auf einer Linie. Sie decken sich nicht gegenseitig und sind oft schwach.' },
  { id: 'rueckstaendig', term: 'Rückständiger Bauer', forms: ['rückständiger Bauer', 'rückständige Bauer', 'rückständigen Bauern'], lesson: 'c-bauernschwaechen',
    text: 'Ein Bauer, der hinter seinen Nachbarn zurückgeblieben ist und nicht mehr von Bauern gedeckt werden kann; das Feld vor ihm ist oft ein Vorposten des Gegners.' },
  { id: 'haengend', term: 'Hängende Bauern', forms: ['hängende Bauern', 'hängenden Bauern', 'Hängende Bauern'], lesson: 'c-haengende-bauern',
    text: 'Zwei Bauern nebeneinander auf halboffenen Linien, meist c und d, ohne eigene Bauern auf den Nachbarlinien: stark im Zentrum, aber angreifbar.' },
  { id: 'bauernkette', term: 'Bauernkette', forms: ['Bauernkette', 'Bauernketten'], lesson: 'c-bauernketten',
    text: 'Diagonal hintereinanderstehende Bauern, die sich decken. Angegriffen wird sie am besten an ihrer Basis.' },
  { id: 'hebel', term: 'Hebel', forms: ['Hebel', 'Bauernhebel'], lesson: 'c-bauernketten',
    text: 'Ein Bauernzug, der einen gegnerischen Bauern angreift und so den Abtausch anbietet; damit öffnet man Linien.' },
  { id: 'mehrheit', term: 'Bauernmehrheit', forms: ['Bauernmehrheit'], lesson: 'e-bauernmehrheit',
    text: 'Mehr Bauern als der Gegner auf einem Flügel; daraus lässt sich ein Freibauer bilden.' },
  { id: 'minoritaet', term: 'Minoritätsangriff', forms: ['Minoritätsangriff'], lesson: 'c-karlsbad',
    text: 'Weniger Bauern greifen eine gegnerische Bauernmehrheit an, um dort Schwächen zu erzeugen – typisch in der Karlsbader Struktur mit b4–b5.' },
  { id: 'karlsbad', term: 'Karlsbader Struktur', forms: ['Karlsbader Struktur'], lesson: 'c-karlsbad',
    text: 'Bauernstruktur aus dem Damengambit nach dem Abtausch auf d5: weiße Bauern auf d4 und e3 gegen schwarze auf c6 und d5. Typischer Plan für Weiß ist der Minoritätsangriff.' },
  { id: 'maroczy', term: 'Maróczy-Aufbau', forms: ['Maróczy-Aufbau', 'Maroczy-Aufbau'], lesson: 'c-maroczy-igel',
    text: 'Weiße Bauern auf c4 und e4 gegen Sizilianisch: viel Raum und feste Kontrolle über das Feld d5.' },
  { id: 'igel', term: 'Igel', forms: ['Igel', 'Igelaufbau'], lesson: 'c-maroczy-igel',
    text: 'Schwarzer Aufbau mit Bauern auf a6, b6, d6 und e6: wenig Raum, aber elastisch, mit den Gegenstößen … b5 und … d5.' },
  { id: 'vorposten', term: 'Vorposten', forms: ['Vorposten'], lesson: 'c-vorposten',
    text: 'Ein Feld in der gegnerischen Hälfte, das kein gegnerischer Bauer mehr angreifen kann – ideal für einen Springer.' },
  { id: 'offen', term: 'Offene Linie', forms: ['offene Linie', 'offenen Linie', 'offene Linien', 'offenen Linien'], lesson: 'c-offene-linie',
    text: 'Eine Linie ohne Bauern. Dort wirken Türme und Dame am stärksten.' },
  { id: 'halboffen', term: 'Halboffene Linie', forms: ['halboffene Linie', 'halboffenen Linie', 'halboffene Linien'], lesson: 'c-offene-linie',
    text: 'Eine Linie, auf der nur noch gegnerische Bauern stehen; sie eignet sich für den Angriff mit dem Turm.' },
  { id: 'laeuferpaar', term: 'Läuferpaar', forms: ['Läuferpaar'], lesson: 'c-laeufer',
    text: 'Beide Läufer gegen Läufer und Springer oder zwei Springer – in offenen Stellungen meist ein Vorteil.' },
  { id: 'fianchetto', term: 'Fianchetto', forms: ['Fianchetto'],
    text: 'Der Läufer zieht nach b2 oder g2 (Schwarz: b7 oder g7), nachdem der Springerbauer ein Feld vorgerückt ist. Er wirkt dann auf der langen Diagonale.' },
  { id: 'gambit', term: 'Gambit', forms: ['Gambit'],
    text: 'Eröffnung, in der eine Seite einen Bauern, selten mehr, opfert, um Entwicklung, Zentrum oder Angriff zu gewinnen.' },
  { id: 'qualitaet', term: 'Qualität', forms: ['Qualität', 'Qualitätsopfer'], lesson: 'c-qualitaetsopfer',
    text: 'Der Wertunterschied zwischen Turm und Leichtfigur. Wer einen Turm für Läufer oder Springer gibt, opfert die Qualität.' },
  { id: 'leichtfigur', term: 'Leichtfigur', forms: ['Leichtfigur', 'Leichtfiguren'],
    text: 'Läufer und Springer, je etwa drei Bauern wert. Turm und Dame heißen Schwerfiguren.' },
  { id: 'entwicklung', term: 'Entwicklung', forms: ['Entwicklung'], lesson: 'a-eroeffnung',
    text: 'Das Herausbringen der Figuren von der Grundreihe in der Eröffnung, damit sie am Spiel teilnehmen.' },
  { id: 'tempo', term: 'Tempo', forms: ['Tempo', 'Tempi'],
    text: 'Ein Zug als Zeiteinheit: Wer mit Drohung entwickelt, gewinnt ein Tempo; wer dieselbe Figur ohne Not zweimal zieht, verliert eines.' },
  { id: 'zentrum', term: 'Zentrum', forms: ['Zentrum'], lesson: 'a-eroeffnung',
    text: 'Die Felder d4, e4, d5 und e5 und ihre Umgebung. Wer sie beherrscht, hat mehr Raum für seine Figuren.' },
  { id: 'prophylaxe', term: 'Prophylaxe', forms: ['Prophylaxe'], lesson: 'c-prophylaxe',
    text: 'Vorbeugen: einen Plan des Gegners verhindern, bevor er ihn ausführen kann.' },
  { id: 'blockade', term: 'Blockade', forms: ['Blockade'], lesson: 'c-blockade',
    text: 'Eine Figur, am besten ein Springer, stellt sich direkt vor einen gegnerischen Bauern und hält ihn auf.' },
  { id: 'ungleichgewicht', term: 'Ungleichgewicht', forms: ['Ungleichgewicht', 'Ungleichgewichte'], lesson: 'c-ungleichgewichte',
    text: 'Ein Unterschied zwischen beiden Stellungen, etwa Läufer gegen Springer oder verschiedene Bauernstrukturen. Danach richtet sich der Plan.' },
  { id: 'initiative', term: 'Initiative', forms: ['Initiative'],
    text: 'Die Möglichkeit, dem Gegner durch Drohungen das Handeln aufzuzwingen.' },
  { id: 'kompensation', term: 'Kompensation', forms: ['Kompensation'],
    text: 'Ausgleich für geopfertes Material, etwa durch Entwicklungsvorsprung, Angriff oder die bessere Bauernstruktur.' },
  { id: 'randbauer', term: 'Randbauer', forms: ['Randbauer', 'Randbauern'], lesson: 'e-vancura',
    text: 'Ein Bauer auf der a- oder h-Linie. Im Endspiel ist er oft schwerer zu gewinnen, weil der König nicht seitlich an ihm vorbeikommt.' },
  { id: 'kandidaten', term: 'Kandidatenzüge', forms: ['Kandidatenzüge', 'Kandidatenzug'], lesson: 'b-kandidatenzuege',
    text: 'Die ernsthaft infrage kommenden Züge einer Stellung, die man vor der Entscheidung durchrechnet: zuerst Schachs, Schlagzüge und Drohungen.' },
  { id: 'patzer', term: 'Patzer', forms: ['Patzer'],
    text: 'In LensoSchach ein Zug, der die Gewinnchancen laut Engine um mindestens 15 Prozentpunkte senkt (Zeichen ??). Fehler (?) senken sie um 10 bis 15, Ungenauigkeiten (?!) um 5 bis 10 Prozentpunkte.' },
  { id: 'ungenau', term: 'Ungenauigkeit', forms: ['Ungenauigkeit', 'Ungenauigkeiten'],
    text: 'In LensoSchach ein Zug, der die Gewinnchancen laut Engine um 5 bis 10 Prozentpunkte senkt (Zeichen ?!).' },
  { id: 'bauerneinheit', term: 'Bauerneinheit', forms: ['Bauerneinheit', 'Bauerneinheiten'],
    text: 'Maß für die Bewertung der Engine: +1,0 heißt etwa einen Bauern Vorteil für Weiß, negative Zahlen sprechen für Schwarz.' },
  { id: 'genauigkeit', term: 'Genauigkeit', forms: ['Genauigkeit'],
    text: 'In LensoSchach: wie nah die Züge einer Seite an den besten Zügen liegen, gemessen am Verlust an Gewinnchancen je Zug (Verfahren wie bei Lichess), von 0 bis 100 %.' },
  { id: 'spielbewertung', term: 'Spielbewertung', forms: ['Spielbewertung'],
    text: 'In LensoSchach eine Note von 1,00 bis 10,00 für eine Partie, linear aus der Genauigkeit berechnet: 100 % ergeben 10,00, 0 % ergeben 1,00.' },
  { id: 'eco', term: 'ECO-Code', forms: ['ECO-Code', 'ECO-Codes'],
    text: 'Einteilung der Eröffnungen nach der Encyclopaedia of Chess Openings in die Bereiche A bis E mit Codes von A00 bis E99.' },
  { id: 'fen', term: 'FEN', forms: ['FEN'],
    text: 'Forsyth-Edwards-Notation: eine Stellung in einer Zeile – Figuren je Reihe, Seite am Zug, Rochaderechte, En-passant-Feld und Zugzähler.' },
  { id: 'pgn', term: 'PGN', forms: ['PGN'],
    text: 'Portable Game Notation: Textformat für Partien mit Kopfzeilen (Spieler, Datum, Ergebnis) und den Zügen in englischer Kurznotation.' },
];

const byId = new Map(GLOSSARY.map((g) => [g.id, g]));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Ein Muster für alle Schreibweisen, längste zuerst; Wortgrenzen auch für Umlaute
const FORMS = GLOSSARY.flatMap((g) => g.forms.map((f) => [f, g.id])).sort((a, b) => b[0].length - a[0].length);
const FORM_ID = new Map(FORMS);
// ohne Lookbehind, damit auch ältere Safari-Versionen das Muster verstehen; Wortgrenzen prüft wordAt()
const RE = new RegExp(`(${FORMS.map(([f]) => f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gu');
const WORDCH = /[\p{L}\p{N}-]/u;
const wordAt = (text, i, len) => !(i > 0 && WORDCH.test(text[i - 1])) && !(i + len < text.length && WORDCH.test(text[i + len]));
const SKIP = 'a, button, select, textarea, input, .term, code, .chip, .b-board, svg, .q-seq, .no-gloss, .op-path, h1';

// Markiert in root das erste Vorkommen jedes Begriffs (außer den schon markierten)
export function glossify(root) {
  if (!root) return;
  const have = new Set([...root.querySelectorAll('.term')].map((e) => e.dataset.term));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim().length > 2 && !n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (let node of nodes) {
    let guard = 0;
    while (node && guard++ < 20) {
      const text = node.nodeValue;
      let m = null; let found = null;
      // nächster Treffer, dessen Begriff noch nicht markiert ist
      RE.lastIndex = 0;
      let r;
      while ((r = RE.exec(text))) {
        const id = FORM_ID.get(r[1]);
        if (wordAt(text, r.index, r[1].length) && !have.has(id)) { m = r; found = { id, index: r.index, len: r[1].length }; break; }
        RE.lastIndex = r.index + 1;
      }
      if (!m) break;
      have.add(found.id);
      const after = node.splitText(found.index);
      const rest = after.splitText(found.len);
      const span = document.createElement('span');
      span.className = 'term'; span.dataset.term = found.id; span.tabIndex = 0;
      span.setAttribute('role', 'button'); span.setAttribute('aria-describedby', 'term-tip');
      span.textContent = after.nodeValue;
      after.replaceWith(span);
      node = rest;
    }
  }
}

// Kurzerklärung (ein Element für alle Begriffe) und Beobachtung der Textbereiche
export function setupGlossary({ roots = [], onOpen = () => {} } = {}) {
  const tip = document.createElement('div');
  tip.id = 'term-tip'; tip.className = 'term-tip'; tip.setAttribute('role', 'tooltip'); tip.hidden = true;
  document.body.appendChild(tip);
  let cur = null; let hideT = null;
  const show = (el) => {
    const g = byId.get(el.dataset.term); if (!g) return;
    clearTimeout(hideT); cur = el;
    tip.innerHTML = `<b>${esc(g.term)}</b> ${esc(g.text)} <button type="button" class="term-more" data-term-open="${g.id}">Im Lexikon${g.lesson ? ' und zur Lektion' : ''}</button>`;
    tip.hidden = false;
    const r = el.getBoundingClientRect(); const w = Math.min(320, window.innerWidth - 16);
    tip.style.width = `${w}px`;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    tip.style.left = `${left + window.scrollX}px`;
    const below = r.bottom + 8 + tip.offsetHeight < window.innerHeight || r.top < tip.offsetHeight + 16;
    tip.style.top = `${(below ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + window.scrollY}px`;
  };
  const hide = (now) => { clearTimeout(hideT); hideT = setTimeout(() => { tip.hidden = true; cur = null; }, now ? 0 : 250); };
  document.addEventListener('mouseover', (e) => { const t = e.target.closest?.('.term'); if (t) show(t); else if (cur && !e.target.closest?.('.term-tip')) hide(); });
  document.addEventListener('focusin', (e) => { const t = e.target.closest?.('.term'); if (t) show(t); });
  document.addEventListener('focusout', (e) => { if (e.target.closest?.('.term') && !tip.contains(e.relatedTarget)) hide(); });
  document.addEventListener('click', (e) => {
    const more = e.target.closest?.('[data-term-open]');
    if (more) { hide(true); onOpen(more.dataset.termOpen); return; }
    const t = e.target.closest?.('.term');
    if (t) { e.preventDefault(); if (cur === t && !tip.hidden) hide(true); else show(t); return; }
    if (!e.target.closest?.('.term-tip')) hide(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !tip.hidden) hide(true);
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('term')) { e.preventDefault(); const g = e.target.dataset.term; onOpen(g); }
  });
  window.addEventListener('scroll', () => { if (!tip.hidden) hide(true); }, { passive: true });
  // Textbereiche beobachten: neu gezeichnete Inhalte bekommen ihre Markierungen
  const pending = new Set(); let raf = 0;
  const run = () => { raf = 0; for (const r of pending) glossify(r); pending.clear(); };
  for (const r of roots.filter(Boolean)) {
    new MutationObserver(() => { pending.add(r); if (!raf) raf = requestAnimationFrame(run); }).observe(r, { childList: true, subtree: true, characterData: true });
    glossify(r);
  }
}

// Lexikonseite: Liste mit Suche; open(id) springt zu einem Begriff
export function renderLexicon(listEl, query = '', focusId = null) {
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const q = norm(query.trim());
  const items = [...GLOSSARY].sort((a, b) => a.term.localeCompare(b.term, 'de'))
    .filter((g) => !q || norm(`${g.term} ${g.forms.join(' ')} ${g.text}`).includes(q));
  listEl.innerHTML = items.length ? items.map((g) => `<div class="lex-item${g.id === focusId ? ' focus' : ''}" id="lex-${g.id}"><dt>${esc(g.term)}</dt><dd>${esc(g.text)}${g.lesson ? ` <button type="button" class="btn small ghost" data-lex-lesson="${g.lesson}">Zur Lektion</button>` : ''}</dd></div>`).join('')
    : '<p class="fine">Kein Begriff gefunden.</p>';
  if (focusId) listEl.querySelector(`#lex-${focusId}`)?.scrollIntoView({ block: 'center' });
}
