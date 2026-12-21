// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  subjectsIntro: 'Testiramo 2 verzije prvog mejla u istoj sekvenci (A: naslov A + tekst za verziju A, B: naslov B + tekst za verziju B): alat sam deli kontakte pola-pola i pokazuje open i reply rate za svaku verziju. Pobednika biraj po reply rate-u, tek kad svaka verzija ima bar 50 poslatih mejlova.',
  subjects: [
    ['A', 'Profil za {{company_za}} na Medicena.rs', 'Vidljivost: ustanova dobija profil na mestu gde pacijenti traže usluge'],
    ['B', 'Više pacijenata za {{company_za}} preko Medicena.rs', 'Korist: više pregleda za ustanovu'],
  ],
  bodyA: `{{pozdrav}},

Vaša ustanova već ima profil na Medicena.rs, a pacijenti koji ga pronađu odlaze direktno na Vaš sajt.

To je danas važnije nego ikad: svaka četrnaesta pretraga na Google-u tiče se zdravlja, i sve više pacijenata pre pregleda prvo uporedi cene na internetu.

Ono što pacijent vidi na Vašem profilu u tom trenutku utiče na to da li će izabrati Vas ili nekog drugog.

Pripremio sam kratak pregled kako Vas pacijenti trenutno vide i šta bi moglo da Vam donese više poseta. Da li želite da Vam ga pokažem? Dovoljno je 15 minuta, u terminu koji Vama odgovara.

Srdačan pozdrav,`,
  bodyANote: 'Ide uz naslov A. Bez linka i bez podataka sa sajta: konkretne brojke čuvamo za sastanak. "Svaka četrnaesta pretraga" je Google-ov podatak (oko 7% pretraga je o zdravlju, 2019). {{pozdrav}} piše "Poštovani Ime" (ili "Poštovana" za žensko ime) kada postoji first_name, a inače samo "Poštovani".',
  bodyB: `{{pozdrav}},

Svakog dana pacijenti na Medicena.rs upoređuju cene usluga iz oblasti {{oblast|Vaše specijalnosti}} u {{grad_u|Vašem gradu}} i biraju gde će otići na pregled.

Vaša ustanova je već među ponuđenima, ali ono što pacijent vidi pre nego što odluči zavisi od toga kako je Vaš profil postavljen.

Upravo tu se najčešće gubi deo pacijenata koji su već bili zainteresovani.

Rado bih Vam pokazao šta pacijenti vide kada traže Vaše usluge i šta ih vodi ka Vama, a šta ka drugima. Da li imate 15 minuta, u terminu koji Vama odgovara?

Srdačan pozdrav,`,
  bodyBNote: 'Ide uz naslov B. Popuni kolone oblast (oblik posle "iz oblasti", npr. stomatologije) i grad_u (npr. Beogradu, Novom Sadu); ako su prazne, piše "Vaše specijalnosti" i "Vašem gradu". Bez linka i bez podataka sa sajta. {{pozdrav}} radi isto kao u verziji A.',
};
