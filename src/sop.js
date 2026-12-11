// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  subjectsIntro: 'Testiramo 2 verzije prvog mejla u istoj sekvenci (A: naslov A + tekst za verziju A, B: naslov B + tekst za verziju B): alat sam deli kontakte pola-pola i pokazuje open i reply rate za svaku verziju. Pobednika biraj po reply rate-u, tek kad svaka verzija ima bar 50 poslatih mejlova.',
  subjects: [
    ['A', 'Profil za {{company_za}} na Medicena.rs – objedinjeno mesto medicinskih usluga', 'Vidljivost: ustanova dobija profil na mestu gde pacijenti traže usluge'],
    ['B', 'Više zakazanih pregleda za {{company_za}} preko platforme Medicena.rs', 'Korist: više pregleda za ustanovu'],
  ],
  bodyA: `Poštovani/a {{ime_ili_tim}},

pacijenti danas često pretražuju više različitih sajtova kako bi uporedili cene i pronašli odgovarajući pregled, zbog čega smo kreirali Medicena.rs – objedinjeno mesto medicinskih usluga.

Vaš profil je već kreiran i dostupan korisnicima ({{profil_link}}), odakle ih direktno usmeravamo ka Vašem sajtu.

Želeli bismo da Vam predstavimo kako možemo dodatno da unapredimo Vaš profil i ostvarimo saradnju.

Da li imate 15 minuta ove nedelje da zakažemo sastanak o potencijalnoj saradnji?

Srdačan pozdrav,`,
  bodyANote: 'Ide uz naslov A. Treba kolona profil_link u CSV-u. {{ime_ili_tim}} ubacuje ime iz kolone first_name, a kada je prazna, piše "tim klinike" i naziv klinike.',
  bodyB: `Poštovani/a {{ime_ili_tim}},

svakog dana pacijenti na platformi Medicena.rs upoređuju cene i usluge iz oblasti {{oblast|Vaše specijalnosti}} u {{grad_u|Vašem gradu}}, odakle direktno odlaze na sajt klinike koju izaberu.

Profil ustanove {{company}} se već nalazi u našoj pretrazi ({{profil_link}}), međutim način na koji su Vaše usluge trenutno prikazane ne koristi pun potencijal ove platforme.

Želeli bismo da zajedno optimizujemo prikaz Vaše klinike i ostvarimo saradnju koja će Vam doneti još više poseta od strane pacijenata spremnih za pregled.

Da li imate 15 minuta ove nedelje da zakažemo sastanak o potencijalnoj saradnji?

Srdačan pozdrav,`,
  bodyBNote: 'Ide uz naslov B. Treba 3 kolone u CSV-u: oblast (u obliku posle "iz oblasti", npr. stomatologije), grad_u (npr. Beogradu, Novom Sadu) i profil_link (direktan link ka profilu klinike). Kontakte bez profil_link ne ubacuj u ovu sekvencu: Preview pokazuje koja polja fale. {{ime_ili_tim}} ubacuje ime iz kolone first_name, a kada je prazna, piše "tim klinike" i naziv klinike.',
};
