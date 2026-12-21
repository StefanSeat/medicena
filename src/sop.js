// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  subjectsIntro: 'Testiramo 2 verzije prvog mejla u istoj sekvenci (A: naslov A + tekst za verziju A, B: naslov B + tekst za verziju B): alat sam deli kontakte pola-pola i pokazuje open i reply rate za svaku verziju. Pobednika biraj po reply rate-u, tek kad svaka verzija ima bar 50 poslatih mejlova.',
  subjects: [
    ['A', 'Profil za {{company_za}} na Medicena.rs', 'Vidljivost: ustanova dobija profil na mestu gde pacijenti traže usluge'],
    ['B', 'Više pacijenata za {{company_za}} preko Medicena.rs', 'Korist: više pregleda za ustanovu'],
  ],
  bodyA: `{{pozdrav}},

Medicena.rs je platforma na kojoj pacijenti na jednom mestu upoređuju cene medicinskih usluga u privatnim laboratorijama i ustanovama širom Srbije.

Vaša ustanova već ima profil na platformi, a pacijenti koji ga pronađu odlaze direktno na Vaš sajt.

To je danas važnije nego ikad: svaka 14. pretraga na Google-u tiče se zdravlja, i sve više pacijenata pre pregleda prvo uporedi cene na internetu.

Kada sve ustanove izgledaju isto, pacijent bira onu koja se izdvoji.

Pripremio sam kratak pregled kako bi istaknut prikaz izgledao za Vašu ustanovu kroz partnerski paket. Da li želite da Vam ga pokažem? Dovoljno je 15 minuta, u terminu koji Vama odgovara.

Srdačan pozdrav,`,
  bodyANote: 'Ide uz naslov A. Bez linka i bez podataka sa sajta: konkretne brojke čuvamo za sastanak. "Svaka 14. pretraga" je Google-ov podatak (oko 7% pretraga je o zdravlju, 2019). {{pozdrav}} piše "Poštovani Ime" (ili "Poštovana" za žensko ime) kada postoji first_name, a inače samo "Poštovani".',
  bodyB: `{{pozdrav}},

Svakog dana pacijenti na Medicena.rs upoređuju cene medicinskih usluga u Srbiji i biraju kome će se javiti.

Vaša ustanova je već među ponuđenima, ali trenutno izgleda isto kao i sve ostale na listi.

Ustanove koje imaju partnerski paket dobijaju istaknut prikaz, pa ih pacijent primeti pre ostalih.

Rado bih Vam pokazao kako taj prikaz izgleda i šta bi značio za Vašu ustanovu. Da li imate 15 minuta, u terminu koji Vama odgovara?

Srdačan pozdrav,`,
  bodyBNote: 'Ide uz naslov B. Bez linka i bez podataka sa sajta. Ne treba popunjavati nijednu dodatnu kolonu. {{pozdrav}} radi isto kao u verziji A.',
};
