# MerLet's Go!

Een lokale roosterapp met een React- en TypeScript-frontend, Tailwind CSS en een Node.js-server.

## Raspberry Pi installeren

Gebruik Raspberry Pi OS **64-bit met desktop** op basis van Bookworm of Trixie, met internet, een touchscreen en een scanner. Raspberry Pi OS Lite wordt niet ondersteund. De Raspberry Pi 3 Model B kan worden gebruikt, maar heeft slechts 1 GB geheugen. Controleer de architectuur:

```sh
dpkg --print-architecture
```

Dit moet `arm64` tonen. Meld je op de Pi aan als de gebruiker die de kiosk moet draaien; gebruik **geen** root-shell. Voer deze commando's uit in een terminal:

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl
curl -fsSL https://raw.githubusercontent.com/phjdreef/merletsgo/main/scripts/install.sh \
  -o "$HOME/merletsgo-install.sh" && sh "$HOME/merletsgo-install.sh"
```

Je kunt bij `sudo` om je eigen wachtwoord worden gevraagd. Het script installeert Chromium en, als Docker nog ontbreekt, Docker Engine en de Compose-plugin. Het start de app, schakelt de dagelijkse updatecontrole in en stelt Chromium en de desktop in voor automatisch starten. Het verwijdert geen conflicterende Docker-pakketten; bij een bestaande afwijkende installatie stopt het met een melding.

**Let op:** automatisch aanmelden geeft iedereen met fysieke toegang direct toegang tot dit gebruikersaccount. Chromium gebruikt `--password-store=basic` tegen keyringmeldingen; sla geen wachtwoorden op in deze browser.

Herstart na een geslaagde installatie:

```sh
sudo reboot
```

Na het aanmelden opent Chromium de app schermvullend. De eerste keer koppel je Zermelo met een persoonlijke koppelcode of partnercode. De app is alleen op de Pi bereikbaar via `http://127.0.0.1:3210`. Sluit de kiosk met Alt+F4. Het kioskvenster wacht bij het opstarten maximaal twee minuten op de app.

### Chromium en Docker: gebruikte commando's

Het [installatiescript](./scripts/install.sh) voert onderstaande stappen zelf uit. Ze zijn ter informatie; voer ze niet nogmaals uit als het script is geslaagd. Voor Docker volgt het script de [officiële Debian-instructies](https://docs.docker.com/engine/install/debian/) voor `arm64`.

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl chromium
sudo install -d -m 755 /etc/apt/keyrings
key="$(mktemp)"
curl -fsSL https://download.docker.com/linux/debian/gpg -o "$key"
sudo install -m 644 "$key" /etc/apt/keyrings/docker.asc
rm -f "$key"
. /etc/os-release
printf 'Types: deb\nURIs: https://download.docker.com/linux/debian\nSuites: %s\nComponents: stable\nArchitectures: arm64\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$VERSION_CODENAME" \
  | sudo tee /etc/apt/sources.list.d/docker.sources >/dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
```

Daarna haalt het script de [Compose-configuratie](./compose.yaml) en [update-installatie](./scripts/install-updates.sh) op, start de container, stelt een systemd-timer in en maakt de kioskstart en LightDM-autologin aan. De container gebruikt hostnetwerk omdat de server alleen op `127.0.0.1` luistert.

### Bestaande MeRoosterLet-installatie

Voer dezelfde installatiecommando's hierboven uit als dezelfde Pi-gebruiker. Het script stopt de standaardcontainer tijdelijk, verplaatst `~/.zermelo-rooster` naar `~/.merletsgo` en laat een compatibiliteitslink achter. De koppeling en instellingen blijven behouden. De oude timer en kioskstart worden vervangen. Als beide opslagmappen al afzonderlijk bestaan of de container afwijkt van de standaardinstallatie, stopt het script zonder de gegevens samen te voegen. Start na afloop de Pi opnieuw op.

Voor bestaande Pi's blijft de oude image `ghcr.io/phjdreef/meroosterlet` voorlopig beschikbaar, zodat zij updates kunnen ontvangen totdat de migratie is uitgevoerd. Na de migratie gebruikt de Pi `ghcr.io/phjdreef/merletsgo`.

### Updates en probleemdiagnose

De Pi controleert elke dag om 03:00 op een nieuwe image, inclusief major-versies. Was de Pi toen uit, dan volgt de controle na het opstarten. Alleen bij een nieuwe image herstart de app kort; de pagina wordt na inactiviteit automatisch vernieuwd. Bij een mislukte start probeert de updater de vorige image terug te zetten. Een bewust gestopte container wordt niet door de updatecontrole gestart. De controle werkt de app-image bij, niet de afzonderlijk geïnstalleerde kiosk- en updatescripts.

```sh
sudo systemctl start merletsgo-update.service
sudo systemctl status merletsgo-update.timer
sudo journalctl -u merletsgo-update.service -n 100 --no-pager
sudo docker logs merletsgo
```

GitHub Actions test en publiceert de ARM64-image bij wijzigingen op `main`.

## Starten

Node.js 22.18 of nieuwer en npm zijn vereist.

```sh
npm ci
npm start
```

De app wordt eerst gebouwd en is daarna beschikbaar op `http://127.0.0.1:3210`. Gebruik eventueel `PORT=3213 npm start` voor een andere poort. Stop de app met Ctrl+C.

Per gebruikersaccount kan maar één instantie tegelijk draaien, ook bij gebruik van een andere poort. Na een geforceerde beëindiging kan het enkele seconden duren voordat een achtergebleven vergrendeling verloopt.

## Ontwikkeling

- `src/client/`: React-componenten, API-client en Tailwind-styling.
- `src/server/`: lokale HTTP-server, tokenopslag en Zermelo-koppeling.
- `src/shared/`: gedeelde types en gegevensvalidatie.
- `test/`: tests voor de koppeling en de lokale server.

Na een bronwijziging start je de app opnieuw met `npm start`; dit bouwt frontend en server opnieuw. Met `npm run build` controleer en bouw je de app zonder deze te starten. Met `npm run typecheck` controleer je alleen de types.

Een release maak je vanaf een schone `main`-branch met `npm run version:patch`, `npm run version:minor` of `npm run version:major`. Het commando verhoogt de versie, maakt een commit en tag, bouwt lokaal en pusht beide naar `origin`. GitHub Actions test en bouwt daarna de Docker-image. Als de lokale build of push mislukt, blijven de releasecommit en tag lokaal staan; herstel de fout en push die na een geslaagde build alsnog.

## Koppelen

Vul de portalnaam in (bijvoorbeeld `school` voor `school.zportal.nl`) en gebruik een partner-autorisatiecode van de Zermelo-beheerder. Spaties in een numerieke code worden automatisch verwijderd. De partnercode is eenmalig. De app wisselt hem in en bewaart de token uitsluitend op de lokale server in `~/.merletsgo/connection.json`, met beperkte bestandsrechten. De token staat niet in de browser en het rooster wordt niet opgeslagen. Ontkoppelen verwijdert het lokale bestand; een token intrekken doe je in Zermelo.

Een bestaande lokale installatie blijft de oude map `~/.zermelo-rooster` gebruiken zolang `~/.merletsgo` nog niet bestaat.

De app probeert persoonlijke koppelcodes op dezelfde manier in te wisselen. Als `liveschedule` toegang weigert, probeert de app `/api/v3/appointments` met de leerlingcode. Deze route is met een persoonlijke Merletcollege-koppeling getest. Het `user`-filter is door Zermelo echter als niet-ondersteund gedocumenteerd en kan veranderen. De app controleert of de leerling bij elke teruggegeven afspraak hoort; de beschikbaarheid hangt af van de rechten van het account.

Kies voor een partnerkoppeling onder **Instellingen** in de footer een beschikbaar roosterproject; de app haalt deze op via `/api/partners/~me`. Bij persoonlijke toegang kan de projectlijst niet beschikbaar zijn en kun je het project doorgaans leeg laten. Bij een leerlingnummer van tien cijfers haalt de app het rooster automatisch op; andere leerlingcodes kun je handmatig opvragen. Rechten op de leerling en de gevraagde velden zijn vereist. Als beide roosterroutes de toegang weigeren, meldt de app dat het rooster niet gevonden kan worden of dat je geen rechten hebt.

Kies in de kalender een datum om de bijbehorende week te selecteren. Na het ophalen klapt de zoekopdracht in; met **Week terug** en **Week verder** bekijk je dezelfde leerling in een andere week. In de huidige week springt het rooster naar de huidige of eerstvolgende niet-uitgevallen afspraak. Bij een andere week begint het overzicht bovenaan. Lokalen worden duidelijk naast de afspraken getoond.

Na standaard 10 seconden zonder activiteit verdwijnt het rooster of de foutmelding en keert de app terug naar de invoer. Bij **Instellingen** kun je dit aanpassen van 5 tot 300 seconden en de appversie bekijken. Met **Volgende leerling** in de header kan teruggaan ook direct. Het leerlingnummer wordt gewist en de huidige week geselecteerd; een gekozen roosterproject blijft behouden.

Een barcodescanner die als toetsenbord een leerlingnummer van tien cijfers doorgeeft, kan direct worden gebruikt; een afsluitende Enter is toegestaan. Het leerlingcodeveld krijgt bij de start en na een reset automatisch de focus. Scan wanneer geen ander invoerveld actief is, of selecteer het leerlingcodeveld om daarin te scannen. Zonder pasje opent **Geen pasje?** een numeriek aanraaktoetsenbord; na tien cijfers wordt het rooster automatisch opgehaald.

De app start standaard in het Nederlands. Kies onderaan bij de taalkeuze Nederlands of Engels. De taal, wachttijd en het roosterproject worden lokaal op de server opgeslagen in `~/.merletsgo/settings.json` en blijven na een herstart behouden. Ontkoppelen wist het gekozen roosterproject. Roosterinhoud en eventuele foutdetails van Zermelo zelf blijven in hun oorspronkelijke taal. De appteksten en vertalingen staan in `src/shared/i18n.ts`.

De app luistert alleen op `127.0.0.1` en is bedoeld voor één lokale gebruiker. Het tokenbestand is niet versleuteld; gebruik de app daarom niet op een gedeeld account en beveilig je computer.

## Testen

`npm test` bouwt de app en voert de tests uit.

Bronnen: [authenticatie en autorisatie](https://docs.zportal.nl/docs/authentication_and_authorization.html), [liveschedule](https://docs.zportal.nl/docs/liveschedule.html), [appointments](https://docs.zportal.nl/docs/appointments.html), [API-formaat](https://docs.zportal.nl/docs/de_zermelo_api.html).
