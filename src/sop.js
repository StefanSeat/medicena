// Outreach SOP shown on /sop. Same content as the "Medicena BDR SOP" doc.
export const SOP = {
  rules: [
    'Obraćanje je formalno: Vi i Vaš, velikim slovom.',
    'Pozdrav je uvek "Dobar dan {{first_name}},". Tako nema greške u rodu. Za pravilan vokativ (Petre, Ivane) dodaj kolonu ime_vokativ u CSV i piši {{ime_vokativ|}}.',
    '{{company}} i {{city}} piši samo tamo gde stoje u nominativu (kao subjekat ili posle dvotačke), jer se ne menjaju po padežima. Primer: "Da li {{company}} ima ažuran cenovnik?" a ne "cene za {{company}}".',
    'Uvek stavi rezervu ako polje može biti prazno: {{first_name|}}, {{city|Vašem gradu}}.',
    'Bez slika i priloga. Najviše jedan link, i to tek u drugom ili trećem emailu.',
    'Pre pokretanja: Preview za 3 različita kontakta, pa Send test to me.',
    'Brojevi koje smeš da navodiš (sa sajta): 452 ustanove, 98 gradova, 31.000+ cena, cene se proveravaju svakodnevno. Ništa drugo ne obećavaj dok ne bude potvrđeno.',
  ],
  skeleton: `Naslov: jedan od 3 naslova ispod

Dobar dan {{first_name}},

Prva rečenica: zašto pišete baš njima (vrsta ustanove, usluga, grad).
Druga rečenica: problem ili prilika koju vide pacijenti.
Treća rečenica: šta Medicena radi, sa jednim brojem.
Poslednja rečenica: jedno pitanje na koje se odgovara sa da ili ne.`,
  subjects: [
    ['{{company}} na Mediceni', 'Opcija 1, 3 ili 4', 'Naziv njihove ustanove privlači pažnju, a ime Medicena odmah kaže o čemu se radi'],
    ['Da li su ove cene tačne?', 'Opcija 2', 'Pitanje budi radoznalost i poziva na odgovor'],
    ['Kratko pitanje, {{first_name}}', 'Bilo koja opcija', 'Lično i neutralno, ne zvuči kao prodaja'],
  ],
  options: [
    ['Pacijenti već porede cene', 'Prvi email', `Dobar dan {{first_name}},

pacijenti danas pre zakazivanja porede cene. Na Mediceni to rade za više od 31.000 cena u 452 ustanove širom Srbije.

Želim da i Vaša ustanova bude prikazana sa tačnim cenama, kako bi Vas našli pacijenti koji traže Vaše usluge.

Da li ste Vi zaduženi za cenovnik ili da se obratim nekom drugom?`],
    ['Tačnost cena', 'Prvi email, uz naslov 2', `Dobar dan {{first_name}},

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
