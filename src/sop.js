// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  rules: [
    'Obraćanje je formalno: Vi i Vaš, velikim slovom.',
    'Pozdrav je uvek "Dobar dan {{first_name}},". Tako nema greške u rodu. Za pravilan vokativ (Petre, Ivane) dodaj kolonu ime_vokativ u CSV i piši {{ime_vokativ|}}. Verzija B počinje sa "Poštovani/a {{ime_ili_tim}}," (ime, ili "tim klinike" + naziv kada imena nema).',
    '{{company}} i {{city}} se ne menjaju po padežima. U tekstu ih piši u nominativu ("Da li {{company}} ima ažuran cenovnik?"). Posle "za" piši {{company_za}}: ako naziv počinje rečju koja se menja (Poliklinika → Polikliniku), dodaj kolonu company_za u CSV sa tim oblikom. Ako je kolona prazna, koristi se običan naziv.',
    'Uvek stavi rezervu ako polje može biti prazno: {{first_name|}}, {{city|Vašem gradu}}.',
    'Bez slika i priloga. Najviše jedan link, i to tek u drugom ili trećem emailu.',
    'Pre pokretanja: Preview za 3 različita kontakta (i za verziju A i za B), pa Send test to me.',
    'Brojevi koje smeš da navodiš (sa sajta): 452 ustanove, 98 gradova, 31.000+ cena, cene se proveravaju svakodnevno. Ništa drugo ne obećavaj dok ne bude potvrđeno.',
  ],
  skeleton: `Naslov: verzija A ili B ispod

Dobar dan {{first_name}},

Prva rečenica: zašto pišete baš njima (vrsta ustanove, usluga, grad).
Druga rečenica: problem ili prilika koju vide pacijenti.
Treća rečenica: šta Medicena radi, sa jednim brojem.
Poslednja rečenica: jedno pitanje na koje se odgovara sa da ili ne.`,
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
  options: [
    ['Pacijenti već porede cene', 'Prvi email', `Dobar dan {{first_name}},

pacijenti danas pre zakazivanja porede cene. Na Mediceni to rade za više od 31.000 cena u 452 ustanove širom Srbije.

Želim da i Vaša ustanova bude prikazana sa tačnim cenama, kako bi Vas našli pacijenti koji traže Vaše usluge.

Da li ste Vi zaduženi za cenovnik ili da se obratim nekom drugom?`],
    ['Tačnost cena', 'Prvi email', `Dobar dan {{first_name}},

na Mediceni pacijenti upoređuju cene analiza i pregleda, a cene proveravamo svakodnevno.

Pre nego što pacijent vidi Vaše cene, želim da proverim da su tačne. Da li {{company}} ima ažuran cenovnik koji možemo da prikažemo?

Dovoljno je da odgovorite sa "da" i poslaću Vam detalje.`],
    ['Poređenje u gradu', 'Prvi email', `Dobar dan {{first_name}},

Medicena pokriva 98 gradova u Srbiji i pacijenti kod nas biraju ustanovu po ceni i usluzi.

Kada pacijent u {{city|Vašem gradu}} traži uslugu koju Vi nudite, važno je da Vas vidi u poređenju, sa tačnom cenom.

Da li želite da proverimo kako se Vaša ustanova trenutno prikazuje?`],
    ['Najkraća', 'Prvi email ili A/B test', `Dobar dan {{first_name}},

Medicena je sajt na kom pacijenti u Srbiji porede cene medicinskih usluga.

Da li želite da {{company}} bude prikazana sa tačnim cenama?

Ako niste Vi prava osoba, kome da se obratim?`],
    ['Follow-up', 'Posle 3 dana, bez naslova', `Dobar dan {{first_name}},

samo da se moja poruka ne izgubi u inboxu.

Ako je lakše, pošaljite mi cenovnik u bilo kom obliku (PDF, slika ili link), a ja ću ga pripremiti za prikaz. Vama ostaje samo da potvrdite.

Da li to ima smisla za Vas?`],
    ['Poslednji email', 'Posle još 4 dana, bez naslova', `Dobar dan {{first_name}},

neću Vam više slati poruke o ovome.

Ako Vam ikad bude značilo da Vaše cene budu vidljive pacijentima na Mediceni, samo odgovorite na ovaj email.

Ako je neko drugi zadužen za cenovnik, biću Vam zahvalan na kontaktu.`],
  ],
};
