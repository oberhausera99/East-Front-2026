/** Minden hangolható játékérték egy helyen. Távolság: méter, idő: másodperc, sebesség: m/s. */
export const C = {
  halfW: 400,        // a pálya fél szélessége
  zone: 600,         // a halálzóna mélysége a frontvonaltól, mindkét irányban
  safe: 250,         // a biztonsági zóna mélysége
  teamSize: 10,
  operators: 3,      // ennyi drónkezelő csapatonként
  matchTime: 20 * 60,
  flagTime: 5,
  flagRadius: 3,
  flags: 5,

  walk: 3.6, sprint: 6.2, crouch: 2.0, prone: 0.95,
  stamina: 9,
  marshSpeed: 0.6, forestSpeed: 0.88,

  hp: 100, regenDelay: 8, regen: 12,
  // A gyalogosok átlagos előrejutása (kiesettek: 0) mozgatja az újraéledési vonalat: (átlag - frontLag) * frontPush, legfeljebb frontMax méter.
  frontLag: 200, frontPush: 1, frontMax: 350, frontCount: 450,   // frontCount: egy katona legfeljebb ennyivel számít bele
  switchTime: 3,                     // újraéledés szerepváltás után
  respawnInf: 6, respawnOp: 10, spawnShield: 3,

  recoil: [0.0085, 0.0034, 0.0019],              // felrúgás állva / guggolva / hasalva, radián lövésenként
  spread: [0.024, 0.0105, 0.006],               // szórás állva / guggolva / hasalva
  mag: 100, fireRate: 10, reload: 3.6, bulletDmg: 26, headDmg: 70, bulletRange: 420,

  droneSpeed: 27, droneTurbo: 38, droneAccel: 2.4, droneHp: 75, droneRadius: 0.36,   // 3 találat; kicsi célpont
  battery: 110, droneReload: 4, botDroneWait: 10,   // új drón ennyi idő múlva; a botok ennyivel többet várnak
  goggles: 1.2,
  landSpeed: 6.5, motion: 45,        // ennél lassabban leszállva nem robban; ilyen közel jelzi a mozgást a földről
  signalFade: 60, signalLost: 220,   // ennyivel a frontvonalon túl gyengül / szakad meg a jel
  blast: 16, blastKill: 5,          // repeszhatás: eddig sebez / eddig biztosan halálos (fedezék nélkül)
  airSense: 1.05,    // milyen gyorsan veszi észre a drón a katonát
  airView: 135, groundView: 150,     // észlelési távolságok
}
/** Napszakok sorban. eyes: mennyire lát a szem és a nappali kamera; heat: mennyire hatékony a hőkamera. */
export const DAY = [
  { name: 'Reggel', eyes: 0.9, heat: 1 },
  { name: 'Dél', eyes: 1, heat: 0.9 },
  { name: 'Délután', eyes: 1, heat: 0.9 },
  { name: 'Naplemente', eyes: 0.75, heat: 0.75 },
  { name: 'Este', eyes: 0.4, heat: 0.22 },
]
export const DAY_LEN = 150        // egy napszak hossza (mp)
/** Hőkamera: hatótáv méterben, és hányszoros akkufogyasztással jár. */
export const THERMAL = { view: 95, drain: 1.6 }
export type Team = 0 | 1
/** A csapat bázisa melyik oldalon van a z tengelyen: kék = -1, vörös = +1. */
export const side = (t: Team) => (t === 0 ? -1 : 1)
export const TEAM = [
  { name: 'Kék', color: 0x3f7fd0, css: '#6fb0ff' },
  { name: 'Vörös', color: 0xc8442f, css: '#ff7a5c' },
]
