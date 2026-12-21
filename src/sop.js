// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  subjectsIntro: 'Testiramo 2 verzije prvog mejla u istoj sekvenci (A: naslov A + tekst za verziju A, B: naslov B + tekst za verziju B): alat sam deli kontakte pola-pola i pokazuje open i reply rate za svaku verziju. Pobednika biraj po reply rate-u, tek kad svaka verzija ima bar 50 poslatih mejlova.',
  subjects: [
    ['A', 'Profil za {{company_za}} na Medicena.rs – objedinjeno mesto medicinskih usluga', 'Vidljivost: ustanova dobija profil na mestu gde pacijenti traže usluge'],
    ['B', 'Više zakazanih pregleda za {{company_za}} preko platforme Medicena.rs', 'Korist: više pregleda za ustanovu'],
  ],
  bodyA: `{{pozdrav}},

pacijenti danas često pretražuju više različitih sajtova kako bi uporedili cene i pronašli odgovarajući pregled, zbog čega smo kreirali Medicena.rs – objedinjeno mesto medicinskih usluga.

Vaš profil je već kreiran i dostupan korisnicima, odakle ih direktno usmeravamo ka Vašem sajtu.

Želeli bismo da Vam predstavimo kako možemo dodatno da unapredimo Vaš profil i ostvarimo saradnju.

Da li imate 15 minuta ove nedelje da zakažemo sastanak o potencijalnoj saradnji?

Srdačan pozdrav,`,
  bodyANote: 'Ide uz naslov A. Bez linka u mejlu: linkovi ka spoljnim sajtovima smanjuju isporuku u inbox. {{pozdrav}} piše "Poštovani Ime" (ili "Poštovana" za žensko ime) kada postoji first_name, a inače "Poštovani tim ustanove" i naziv.',
  bodyB: `{{pozdrav}},

svakog dana pacijenti na platformi Medicena.rs upoređuju cene i usluge iz oblasti {{oblast|Vaše specijalnosti}} u {{grad_u|Vašem gradu}}, odakle direktno odlaze na sajt klinike koju izaberu.

Profil ustanove {{company}} se već nalazi u našoj pretrazi, međutim način na koji su Vaše usluge trenutno prikazane ne koristi pun potencijal ove platforme.

Želeli bismo da zajedno optimizujemo prikaz Vaše klinike i ostvarimo saradnju koja će Vam doneti još više poseta od strane pacijenata spremnih za pregled.

Da li imate 15 minuta ove nedelje da zakažemo sastanak o potencijalnoj saradnji?

Srdačan pozdrav,`,
  bodyBNote: 'Ide uz naslov B. Popuni kolone oblast (u obliku posle "iz oblasti", npr. stomatologije) i grad_u (npr. Beogradu, Novom Sadu); ako su prazne, piše "Vaše specijalnosti" i "Vašem gradu". Bez linka u mejlu. {{pozdrav}} radi isto kao u verziji A.',
};
