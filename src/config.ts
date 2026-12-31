/** Minden hangolható játékérték egy helyen. Távolság: méter, idő: másodperc, sebesség: m/s. */
export const C = {
  halfW: 400,        // a pálya fél szélessége
  zone: 600,         // a halálzóna mélysége a frontvonaltól, mindkét irányban
  safe: 250,         // a biztonsági zóna mélysége
  teamSize: 16,
  operators: 4,      // ennyi drónkezelő csapatonként
  matchTime: 20 * 60, endgame: 12 * 60, overtime: 20 * 60,   // endgame: végjáték, innentől a kitűzött zászló nem vehető le; lejárt idő után hosszabbítás a harmadik zászlóig, legfeljebb overtime
  flagTime: 5, flagDown: 30,   // kitűzés ideje / leszedésé teljesen visszaszorítva (kiegyenlített frontnál az is flagTime)
  flagRadius: 3,
  flags: 3,          // zászlóhelyek száma egy-egy hátországban

  walk: 3.6, sprint: 6.2, crouch: 2.0, prone: 0.95,
  // Leugrás mozgó motorról: a repülés sebessége és ideje
  tumble: { speed: 9.5, time: 0.5 },
  // Motorkerékpár. road, off: végsebesség földúton / terepen (a drón mindig gyorsabb); reach: innen lehet felszállni; roll: sofőr nélkül eddig gurul;
  // crash: ekkora sebességű ütközésnél bukik; back: a felrobbant motor pótlási ideje; lost: ennyi ideig elhagyva új helyre kerül
  bike: { count: 12, road: 20, off: 12, accel: 6.5, brake: 13, reach: 2.6, roll: 4.5, crash: 8, radius: 0.5, back: 50, lost: 100 },
  // Platós kocsi: térfelenként egy; vezető, anyósülés, a platón bárhány ember. roll: vezető nélkül eddig kormányozhatatlanul gurul
  truck: { count: 2, road: 16, off: 8.5, accel: 4, brake: 10, reach: 1.3, roll: 14, crash: 7, radius: 1.15, back: 90, lost: 150 },
  marshSpeed: 0.6, forestSpeed: 0.88,

  hp: 100, regenDelay: 8, regen: 12,
  // A közös frontvonalat a beszivárgók tolják: (bejutott támadók - náluk bent lévők) * frontStep méter, legfeljebb frontMax.
  frontStep: 110, frontMax: 600, frontRate: 0.08, radioFade: 6,   // radioFade: a front visszahúzódásakor ennyi m/s-mal csökken a drónok hatótávja
  // Ellentámadás: jár annak, akinél az ellenség zászlót tűzött ki, vagy akit hold ideig front méternél jobban visszaszorítottak. time: hossza; cool: szünet a következőig; count: ennyi jut egy csapatnak, hosszabbításban már nincs;
  // kick: a front ennyivel lendül a javára; foe: a támadók utánpótlása közben ilyen lassú (túl messze kerültek a bázisuktól)
  surge: { front: 300, hold: 40, time: 75, cool: 45, kick: 350, foe: 25, count: 3 },
  plant: 40,                         // ennyire kell áttolni a frontot, hogy zászlót lehessen kitűzni
  guardBack: 0.8, guardEven: 0.3,    // ennyi botot rendelnek védekezni betörőnként visszaszorítva / máskor
  wave: 3, gather: 90,               // ennyi bot gyűlik össze a roham előtt, ennyire az ellenséges hátországtól
  guardMax: 12, strip: 3,            // legfeljebb ennyi védő / ennyi megy leszedni egy zászlót
  guards: 1,                         // ennyi védő áll közvetlenül a zászlóknál
  switchTime: 3,                     // újraéledés szerepváltás után gyalogosként (kezelőként ilyenkor is respawnOp), csapatváltás után bármelyik szerepben
  respawnInf: 6, respawnOp: 25, respawnMax: 60,   // újraéledés kiegyenlített frontnál; teljesen visszaszorítva mindenkinek respawnMax, közte arányosan
   spawnShield: 3,

  recoil: [0.0085, 0.0034, 0.0019],              // felrúgás állva / guggolva / hasalva, radián lövésenként
  spread: [0.024, 0.0105, 0.006],               // szórás állva / guggolva / hasalva

  droneSpeed: 27, droneTurbo: 38, droneAccel: 2.4, droneHp: 75, droneRadius: 0.36,   // kicsi célpont; a géppuska pontosan 3 találattal szedi le
  battery: 110, droneReload: 0,   // új drón azonnal építhető
  goggles: 0.6,
  landSpeed: 6.5, motion: 45,        // ennél lassabban leszállva nem robban; ilyen közel jelzi a mozgást a földről
  signalFade: 200, signalLost: 420,   // ennyivel a frontvonalon túl gyengül / szakad meg a jel
  airKill: 8, airHit: 1.2,          // drón drón ellen: a robbanás ekkora körben a levegőben is megsemmisíti az ellenségest / ennyire közel összeütköznek
  blast: 16, blastKill: 5,          // repeszhatás: eddig sebez / eddig biztosan halálos (fedezék nélkül)
  airSense: 0.95,    // milyen gyorsan veszi észre a drón a katonát
  airView: 135, groundView: 150,     // észlelési távolságok
}
/** Az 1-4. billentyűn lévő tárgyak (a 0. elem üres). speed: mozgás szorzója; drone: sebzés drónon; quiet: nem árulja el a lövőt. */
export const WEAPONS = [
  { name: '', speed: 1, dmg: 0, head: 0, drone: 0, rate: 1, mag: 0, reserve: 0, reload: 1, spread: 1, recoil: 1, range: 0, draw: 0, auto: false },
  { name: 'Kés', speed: 1.22, dmg: 65, head: 65, drone: 0, rate: 0.55, mag: 0, reserve: 0, reload: 1, spread: 1, recoil: 0, range: 2.3, draw: 0.25, auto: true },
  { name: 'Pisztoly', speed: 1.1, dmg: 21, head: 55, drone: 13, rate: 0.17, mag: 15, reserve: 45, reload: 1.6, spread: 0.75, recoil: 1.5, range: 180, draw: 0.35, auto: false },
  { name: 'Géppuska', speed: 0.92, dmg: 36, head: 130, drone: 25, rate: 0.1, mag: 100, reserve: 200, reload: 3.6, spread: 1, recoil: 1, range: 420, draw: 0.6, auto: true },
  { name: 'Kézigránát', speed: 1.08, dmg: 0, head: 0, drone: 0, rate: 0.6, mag: 3, reserve: 0, reload: 1, spread: 1, recoil: 0, range: 0, draw: 0.4, auto: false },
]
export type Slot = 1 | 2 | 3 | 4
/** Kézigránát: a gyújtó a kibiztosításkor indul; charge: ennyi tartás adja a legnagyobb dobást. */
export const NADE = { fuse: 4.5, charge: 1.6, vMin: 7, vMax: 24, lift: 0.18, gravity: 12, radius: 11, kill: 3.5 }

/** Rombolás. R: a kiütött lyuk sugara, tree: ezen belül dől ki a fa, metal: roncs sebzése (3 pont a teljes szétverés). */
export const BREAK = {
  drone: { R: 1.9, tree: 3.4, metal: 1, pit: 2.7, deep: 1.25, cap: 2.1 }, grenade: { R: 1.15, tree: 1.7, metal: 0.34, pit: 1.5, deep: 0.5, cap: 1.1 }, // pit, deep: a kráter sugara és mélysége, cap: ennél mélyebbre ismételt robbanás sem ás
  bullet: [0, 0.8, 0.5, 1, 0],       // egy találat ereje a kézben tartott tárgy szerint
  tough: { house: 10, ceiling: 9, roof: 35, crate: 6, wall: 16, sandbag: 22, wreck: 1e9 }, // ennyi géppuskatalálat üt lyukat egy fél méteres foltba
  collapse: 0.5,                     // ha a tartófalaknak ennél kisebb része áll, a ház összedől
}

/** Napszakok sorban. eyes: mennyire lát a szem és a nappali kamera; heat: mennyire hatékony a hőkamera. */
export const DAY = [
  { name: 'Reggel', eyes: 0.9, heat: 1 },
  { name: 'Dél', eyes: 1, heat: 0.9 },
  { name: 'Délután', eyes: 1, heat: 0.9 },
  { name: 'Naplemente', eyes: 0.75, heat: 0.75 },
  { name: 'Este', eyes: 0.4, heat: 0.22 },
]
/**
 * Időjárás. Derült szakaszok között eső vagy köd (mp-ben megadott hosszhatárok), ramp: ennyi idő alatt erősödik fel.
 * eyes, heat: a szem és a hőkamera érzékenységének, view, hot: a látótávolságuknak a vesztesége teljes erejű esőben, illetve ködben.
 */
export const WEATHER = {
  clear: [70, 170], wet: [70, 130], ramp: 15, rainChance: 0.55,
  rain: { eyes: 0.25, heat: 0.5, view: 0.15, hot: 0.3 }, fog: { eyes: 0.25, heat: 0.45, view: 0.4, hot: 0.4 },
}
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
