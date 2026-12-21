// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  subjectsIntro: 'Testiramo 2 verzije prvog mejla u istoj sekvenci (A: naslov A + tekst za verziju A, B: naslov B + tekst za verziju B): alat sam deli kontakte pola-pola i pokazuje open i reply rate za svaku verziju. Pobednika biraj po reply rate-u, tek kad svaka verzija ima bar 50 poslatih mejlova.',
  subjects: [
    ['A', 'Profil za {{company_za}} na Medicena.rs', 'Vidljivost: ustanova dobija profil na mestu gde pacijenti traže usluge'],
    ['B', '{{company}} među istaknutim ustanovama na Medicena.rs?', 'Radoznalost: da li je ustanova među istaknutima'],
  ],
  bodyA: `{{pozdrav}},

Vaša ustanova već ima profil na Medicena.rs, gde pacijenti na jednom mestu upoređuju cene medicinskih usluga u Srbiji. Pacijenti sa Vašeg profila odlaze direktno na Vaš sajt.

Svaka 14. pretraga na Google-u tiče se zdravlja i sve više ljudi pre zakazivanja prvo uporedi cene. Kada su sve ustanove prikazane na isti način, pacijent najčešće bira onu koja se prva izdvoji.

Pripremio sam kratak primer kako bi istaknut prikaz za {{company_za}} izgledao kroz saradnju sa nama. Mogu li da Vam ga pošaljem da pogledate, ili da dogovorimo online sastanak od 15 minuta?

Srdačan pozdrav,`,
  bodyANote: 'Ide uz naslov A. Bez linka i bez podataka sa sajta: konkretne brojke čuvamo za sastanak. "Svaka 14. pretraga" je Google-ov podatak (oko 7% pretraga je o zdravlju, 2019). {{pozdrav}} piše "Poštovani Ime" (ili "Poštovana" za žensko ime) kada postoji first_name, a inače samo "Poštovani".',
  bodyB: `{{pozdrav}},

Svakog dana pacijenti na Medicena.rs upoređuju cene medicinskih usluga u Srbiji i biraju kome će se javiti.

{{company}} je već na listi, ali trenutno izgleda isto kao i sve ostale ustanove. Ustanove sa kojima sarađujemo imaju istaknut profil i prve privuku pažnju pacijenata.

Rado bih Vam pokazao kako bi istaknut prikaz izgledao za Vašu ustanovu. Da li Vam odgovara da Vam pošaljem kratak primer, ili da dogovorimo online sastanak od 15 minuta?

Srdačan pozdrav,`,
  bodyBNote: 'Ide uz naslov B. Bez linka i bez podataka sa sajta. Ne treba popunjavati nijednu dodatnu kolonu. {{pozdrav}} radi isto kao u verziji A.',
};
