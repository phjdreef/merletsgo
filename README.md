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

Na het aanmelden opent Chromium de app schermvullend. Stel **voordat leerlingen de app gebruiken** via Koppelen of Instellingen een beheerpincode van 6 tot 10 cijfers in en herhaal deze op het scherm. Er is geen standaardpincode. Koppel daarna Zermelo met een persoonlijke koppelcode of partnercode. De app is alleen op de Pi bereikbaar via `http://127.0.0.1:3210`. Het kioskvenster wacht bij het opstarten maximaal twee minuten op de app.

Instellingen, koppelen en ontkoppelen vragen bij elke toegang om dezelfde beheerpincode. Onder Instellingen staat **Kiosk verlaten**; ook daarvoor wordt de pincode opnieuw gevraagd. De kiosk sluit dan en toont het bureaublad van de automatisch aangemelde Pi-gebruiker. Start de kiosk opnieuw via het bureaublad of herstart de Pi. Een geopend beheerscherm sluit na één minuut zonder activiteit. De taalkeuze blijft zonder pincode beschikbaar.

Raak bij Instellingen of Koppelen een invoerveld aan om het schermtoetsenbord te openen. Bevestig de invoer met **Gereed** of kies **Annuleren**. Voor tijden voer je vier cijfers in, bijvoorbeeld `0830` voor 08:30. Een aangesloten toetsenbord werkt ook.

De pincode wordt als gezouten scrypt-hash opgeslagen in `~/.merletsgo/admin-pin.json`, niet als leesbare pincode. Na vijf onjuiste pogingen volgt een wachttijd van één minuut; die beperking wordt bij een herstart van de app gereset. De pincode beschermt de beheerfuncties in de app, niet de Pi zelf: wie toegang heeft tot het bureaublad, een toetsenbord of de bestanden van de Pi-gebruiker kan de kiosk of beveiliging omzeilen. Beveilig daarom ook de fysieke toegang en het gebruikersaccount.

### Bestaande Pi: kioskknop activeren

De dagelijkse app-update vervangt het kioskscript op de Pi niet. **Na publicatie van deze versie** moet je bij een bestaande installatie eenmalig als dezelfde Pi-gebruiker het script bijwerken:

```sh
curl -fsSL https://raw.githubusercontent.com/phjdreef/merletsgo/main/scripts/kiosk.sh \
  -o "$HOME/.local/bin/merletsgo-kiosk.new" &&
sh -n "$HOME/.local/bin/merletsgo-kiosk.new" &&
install -m 700 "$HOME/.local/bin/merletsgo-kiosk.new" "$HOME/.local/bin/merletsgo-kiosk" &&
rm "$HOME/.local/bin/merletsgo-kiosk.new"
```

Herstart daarna de Pi. Het script gebruikt een afzonderlijk Chromium-profiel; stemmen worden daarin bij het eerste gebruik opnieuw gedownload. Koppeling, instellingen en pincode blijven behouden. Zolang het script niet is bijgewerkt of niet reageert, meldt de knop dat expliciet.

### Pincode vergeten

Voor de standaardinstallatie kan de beheerder op de Pi de app stoppen, alleen het pincodebestand verwijderen en de app weer starten:

```sh
sudo docker stop merletsgo &&
rm -i "$HOME/.merletsgo/admin-pin.json" &&
sudo docker start merletsgo
```

Stel onmiddellijk daarna, voordat leerlingen toegang hebben, een nieuwe pincode in. Koppeling en instellingen blijven bewaard.

### Schermtijden en screensaver

Op Raspberry Pi OS Trixie met de standaard Labwc-desktop gaat het scherm standaard na 15 minuten zonder invoer in standby. Onder **Instellingen → Scherm en screensaver** kun je schooltijden inschakelen en voor iedere dag een begin- en eindtijd kiezen. De eindtijd moet op dezelfde dag na de begintijd liggen. Tijdens schooltijden blijft het scherm aan en verschijnt na één minuut zonder invoer een animatie met klok. De klok en tekst bewegen rustig over het scherm; bij een voorkeur voor minder beweging blijft het beeld stil. Daarbuiten gaat het scherm na één minuut zonder invoer in standby; als het al langer inactief is, gebeurt dit bij het einde van de schooltijd. Wijzigingen gelden binnen enkele seconden. Uitschakelen van de schooltijden herstelt de standaard van 15 minuten.

De Pi blijft aan. Aanraken of scannen zou het scherm weer moeten wekken; afhankelijk van het scherm en de aansluiting kan het ontwaken langer duren of kan een tweede scan nodig zijn. Andere scherm- of energiebesparingsinstellingen kunnen dit beïnvloeden. Op Bookworm wordt schermstandby niet door dit script ingesteld. De schermtijden staan los van de wachttijd waarmee de app een rooster wist. Als de app tijdelijk niet bereikbaar is, gebruikt het schermscript de standaard van 15 minuten.

**Bestaande Trixie-installatie:** de dagelijkse app-update vervangt het schermscript niet. Werk na publicatie van deze versie het script eenmalig bij als dezelfde Pi-gebruiker en herstart daarna de Pi:

```sh
curl -fsSL https://raw.githubusercontent.com/phjdreef/merletsgo/main/scripts/screen-idle.sh \
  -o "$HOME/.local/bin/merletsgo-screen-idle.new" &&
sh -n "$HOME/.local/bin/merletsgo-screen-idle.new" &&
install -m 700 "$HOME/.local/bin/merletsgo-screen-idle.new" "$HOME/.local/bin/merletsgo-screen-idle" &&
rm "$HOME/.local/bin/merletsgo-screen-idle.new"
```

In de instellingen verschijnt een waarschuwing als het bijgewerkte schermscript niet actief is. Koppeling, instellingen en pincode blijven bij deze stap behouden.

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

Een bestaande MerLet's Go!-installatie kan met dezelfde commando's opnieuw worden geïnstalleerd; de koppeling en instellingen blijven behouden. Als de container afwijkt van de standaardinstallatie, stopt het script met een melding.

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

Een release maak je vanaf een schone `main`-branch met `npm run version:patch`, `npm run version:minor` of `npm run version:major`. Het commando verhoogt de versie, maakt een commit en tag, bouwt lokaal en pusht beide naar `origin`. GitHub Actions test en publiceert daarna de Docker-image en maakt bij de bijbehorende tag een GitHub Release met automatisch gegenereerde wijzigingsnotities. Als de lokale build of push mislukt, blijven de releasecommit en tag lokaal staan; herstel de fout en push die na een geslaagde build alsnog. Als de workflow mislukt, herstel de fout en voer hem opnieuw uit.

## Koppelen

Vul de portalnaam in (bijvoorbeeld `school` voor `school.zportal.nl`) en gebruik een partner-autorisatiecode van de Zermelo-beheerder. Spaties in een numerieke code worden automatisch verwijderd. De partnercode is eenmalig. De app wisselt hem in en bewaart de token uitsluitend op de lokale server in `~/.merletsgo/connection.json`, met beperkte bestandsrechten. De token staat niet in de browser en het rooster wordt niet opgeslagen. Ontkoppelen verwijdert het lokale bestand; een token intrekken doe je in Zermelo.

De app probeert persoonlijke koppelcodes op dezelfde manier in te wisselen. Als `liveschedule` toegang weigert, probeert de app `/api/v3/appointments` met de leerlingcode. Deze route is met een persoonlijke Merletcollege-koppeling getest. Het `user`-filter is door Zermelo echter als niet-ondersteund gedocumenteerd en kan veranderen. De app controleert of de leerling bij elke teruggegeven afspraak hoort; de beschikbaarheid hangt af van de rechten van het account.

Kies voor een partnerkoppeling onder **Instellingen** in de footer een beschikbaar roosterproject; de app haalt deze op via `/api/partners/~me`. Bij persoonlijke toegang kan de projectlijst niet beschikbaar zijn en kun je het project doorgaans leeg laten. Bij een leerlingnummer van tien cijfers haalt de app het rooster automatisch op; andere leerlingcodes kun je handmatig opvragen. Rechten op de leerling en de gevraagde velden zijn vereist. Als beide roosterroutes de toegang weigeren, meldt de app dat het rooster niet gevonden kan worden of dat je geen rechten hebt.

Kies in de kalender een datum om de bijbehorende week te selecteren. Na het ophalen klapt de zoekopdracht in; met **Week terug** en **Week verder** bekijk je dezelfde leerling in een andere week. In de huidige week springt het rooster naar de huidige of eerstvolgende niet-uitgevallen afspraak. Bij een andere week begint het overzicht bovenaan. Veeg of sleep over de afspraken om te scrollen. Lokalen en, indien beschikbaar, de lesuren van Zermelo worden naast de tijden getoond.

Na standaard 10 seconden zonder activiteit verdwijnt het rooster of de foutmelding en keert de app terug naar de invoer. Bij **Instellingen** kun je dit aanpassen van 5 tot 300 seconden en de appversie bekijken. Met **Volgende leerling** in de header kan teruggaan ook direct. Het leerlingnummer wordt gewist en de huidige week geselecteerd; een gekozen roosterproject blijft behouden.

Een barcodescanner die als toetsenbord een leerlingnummer van tien cijfers doorgeeft, kan direct worden gebruikt; een afsluitende Enter is toegestaan. Het leerlingcodeveld krijgt bij de start en na een reset automatisch de focus. Scan wanneer geen ander invoerveld actief is, of selecteer het leerlingcodeveld om daarin te scannen. Zonder pasje gebruik je het numerieke aanraaktoetsenbord op het beginscherm; na tien cijfers wordt het rooster automatisch opgehaald.

De app start standaard in het Nederlands. Kies onderaan bij de taalkeuze Nederlands of Engels. De taal, wachttijd en het roosterproject worden lokaal op de server opgeslagen in `~/.merletsgo/settings.json` en blijven na een herstart behouden. Ontkoppelen wist het gekozen roosterproject. Roosterinhoud en eventuele foutdetails van Zermelo zelf blijven in hun oorspronkelijke taal. De appteksten en vertalingen staan in `src/shared/i18n.ts`.

Nederlandse spraakmeldingen wisselen willekeurig tussen de Piper-stemmen Alex, Ronnie en Pim; Engels gebruikt Amy. Deze stemmen zijn alleen beschikbaar in mediumkwaliteit, niet in high. Via **Instellingen** kun je een voorbeeld afspelen en instellen hoeveel minuten vóór een les de melding klinkt (1–60 minuten; standaard 5). De browser haalt de modellen bij het eerste gebruik op van [Hugging Face](https://huggingface.co/rhasspy/piper-voices) (ongeveer 63 MB per stem) en bewaart ze lokaal. De roostertekst wordt op het apparaat verwerkt en niet naar die dienst gestuurd. Tijdens het downloaden of als de lokale stem niet beschikbaar is, gebruikt de app de ingebouwde browserstem. De Nederlandse modellen zijn CC0; de [modelkaart van Amy](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/amy/medium) verwijst voor de licentie naar [Mimic 3 voices](https://github.com/MycroftAI/mimic3-voices). De eerste download en de lokale verwerking kunnen op een Raspberry Pi 3 langer duren.

Na het opstarten bereidt de app de stemmen van de gekozen taal op de achtergrond voor en houdt ze zolang de pagina openstaat in het geheugen. Zo hoeven ze voor volgende meldingen niet opnieuw te worden geladen; het omzetten van de tekst naar spraak kost nog wel tijd. Op apparaten met minder dan 1,5 GiB werkgeheugen wordt maximaal één stem tegelijk geladen om geheugen te sparen. Als het geheugen niet kan worden bepaald, gebruikt de app dezelfde zuinige instelling. Na een herstart of pagina-update moeten de stemmen opnieuw in het geheugen worden geladen.

De app luistert alleen op `127.0.0.1` en is bedoeld voor één lokale gebruiker. Het tokenbestand is niet versleuteld; gebruik de app daarom niet op een gedeeld account en beveilig je computer.

## Testen

`npm test` bouwt de app en voert de tests uit.

De Playwright-tests bootsen Zermelo na met een rooster voor vandaag; een echte roosterverbinding is niet nodig. Installeer Chromium eenmalig met `npx playwright install chromium` en voer ze uit met `npm run test:e2e`.

Bronnen: [authenticatie en autorisatie](https://docs.zportal.nl/docs/authentication_and_authorization.html), [liveschedule](https://docs.zportal.nl/docs/liveschedule.html), [appointments](https://docs.zportal.nl/docs/appointments.html), [API-formaat](https://docs.zportal.nl/docs/de_zermelo_api.html).
