# Zermelo Rooster

Een zelfstandige lokale webapp voor het actuele weekrooster van een leerling.

## Starten

Node.js 20 of nieuwer is vereist; extra pakketten zijn niet nodig.

```sh
cd /Users/pauldreef/Code/zermelo-rooster
npm start
```

Open het adres dat in de terminal verschijnt. Stop de app met Ctrl+C.

## Koppelen

Vul de portalnaam in (bijvoorbeeld `school` voor `school.zportal.nl`) en gebruik een partner-autorisatiecode van de Zermelo-beheerder. Deze code is eenmalig. De app wisselt hem in en bewaart de token uitsluitend op de lokale server in `~/.zermelo-rooster/connection.json`, met beperkte bestandsrechten. De token staat niet in de browser en het rooster wordt niet opgeslagen. Ontkoppelen verwijdert het lokale bestand; een token intrekken doe je in Zermelo.

De app probeert persoonlijke koppelcodes op dezelfde manier in te wisselen. Zermelo documenteert deze methode publiekelijk voor partnercodes, niet voor persoonlijke appcodes: persoonlijke toegang en toegang tot andermans rooster zijn daarom **niet bevestigd** en hangen af van de rechten en ondersteuning van de school. Bij problemen is een partnerkoppeling met leesrechten voor `liveschedule` nodig.

Kies voor een partnerkoppeling een beschikbaar roosterproject; de app haalt deze op via `/api/partners/~me`. Bij persoonlijke toegang kun je zo nodig zelf een project-ID invullen. Voer een leerlingcode en ISO-week in om het rooster op te halen. Rechten op de leerling en de gevraagde velden zijn vereist.

De app luistert alleen op `127.0.0.1` en is bedoeld voor één lokale gebruiker. Het tokenbestand is niet versleuteld; gebruik de app daarom niet op een gedeeld account en beveilig je computer. De API-koppeling is nog niet met een echt schoolportal getest.

## Testen

```sh
npm test
```

Bronnen: [authenticatie en autorisatie](https://docs.zportal.nl/docs/authentication_and_authorization.html), [liveschedule](https://docs.zportal.nl/docs/liveschedule.html), [API-formaat](https://docs.zportal.nl/docs/de_zermelo_api.html).
