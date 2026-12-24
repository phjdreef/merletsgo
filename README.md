# MeRoosterLet

Een lokale roosterapp met een React- en TypeScript-frontend, Tailwind CSS en een Node.js-server.

## Raspberry Pi met Docker

Gebruik 64-bit Raspberry Pi OS met desktop, internet en [Docker Engine](https://docs.docker.com/engine/install/raspberry-pi-os/). De image is voor `linux/arm64`. Controleer met `uname -m` of de Pi `aarch64` toont. De Pi moet rechtstreeks met het touchscreen en de scanner verbonden zijn.

Start Docker en maak een map voor de persoonlijke koppeling:

```sh
sudo systemctl enable --now docker
install -d -m 700 "$HOME/.zermelo-rooster"
sudo docker pull ghcr.io/phjdreef/meroosterlet:latest
sudo docker run -d --name meroosterlet \
  --network host --restart unless-stopped \
  --user "$(id -u):$(id -g)" -e HOME=/home/node \
  -v "$HOME/.zermelo-rooster:/home/node/.zermelo-rooster" \
  ghcr.io/phjdreef/meroosterlet:latest
```

Open op de Pi `http://127.0.0.1:3210` en koppel de app. Docker start de server opnieuw na een herstart, tenzij je de container zelf hebt gestopt. De koppeling blijft in `~/.zermelo-rooster` op de Pi staan, ook als je de container vervangt. De app is alleen op de Pi bereikbaar; hostnetwerk is nodig omdat de server op `127.0.0.1` luistert.

### Het rooster automatisch tonen

Schakel in Raspberry Pi Configuration of `raspi-config` automatisch aanmelden op de desktop in. Installeer daarna het kiosk-startscript voor de aangemelde gebruiker:

```sh
install -d "$HOME/.local/bin" "$HOME/.config/autostart"
curl -fsSL https://raw.githubusercontent.com/phjdreef/zermelo-rooster/main/scripts/kiosk.sh \
  -o "$HOME/.local/bin/meroosterlet-kiosk"
chmod 700 "$HOME/.local/bin/meroosterlet-kiosk"
printf '[Desktop Entry]\nType=Application\nName=MeRoosterLet\nExec="%s/.local/bin/meroosterlet-kiosk"\n' "$HOME" \
  > "$HOME/.config/autostart/meroosterlet.desktop"
```

Na het aanmelden wacht het script maximaal twee minuten op de app en opent Chromium schermvullend. Hiervoor moeten Chromium en `curl` geïnstalleerd zijn. Chromium gebruikt `--password-store=basic` om keyringmeldingen te voorkomen; sla daarom geen wachtwoorden op in deze browser. Sluit de kiosk met Alt+F4. Zonder desktop-aanmelding start wel de server, maar niet het browservenster.

### Automatisch bijwerken

Installeer eenmalig de automatische updatecontrole als de Pi-gebruiker. Hiervoor zijn Docker Compose (`docker compose version`), `curl`, `sudo` en systemd nodig. Het script controleert de bestaande standaardcontainer en zet deze om naar een Compose-installatie; de koppeling en instellingen blijven in dezelfde map staan.

```sh
curl -fsSL https://raw.githubusercontent.com/phjdreef/zermelo-rooster/main/scripts/install-updates.sh \
  -o "$HOME/meroosterlet-install-updates.sh"
sh "$HOME/meroosterlet-install-updates.sh"
```

Het script is bedoeld voor de hierboven beschreven standaardinstallatie. Afwijkende containers worden niet automatisch overgezet. Sluit na deze eenmalige installatie alle Chromium-vensters en meld opnieuw aan, zodat het nieuwste kiosk-script en de automatische paginavernieuwing actief zijn. Als het kiosk-script al eerder geïnstalleerd was, voer dan eerst de download- en `chmod`-commando's uit de vorige sectie opnieuw uit.

De Pi controleert elke dag om 03:00 op een nieuwe image, inclusief major-versies. Was de Pi toen uit, dan volgt de controle na het opstarten. Alleen bij een nieuwe image herstart de app kort; de pagina wordt na inactiviteit automatisch vernieuwd. Bij een mislukte start probeert de updater de vorige image terug te zetten. Een bewust gestopte container wordt niet door de updatecontrole gestart. De controle werkt de app-image bij, niet de afzonderlijk geïnstalleerde kiosk- en updatescripts.

Voor een handmatige controle of probleemdiagnose:

```sh
sudo systemctl start meroosterlet-update.service
sudo systemctl status meroosterlet-update.timer
sudo journalctl -u meroosterlet-update.service -n 100 --no-pager
sudo docker logs meroosterlet
```

Een GitHub Actions-workflow test en publiceert de ARM64-image bij wijzigingen op `main`.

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

Vul de portalnaam in (bijvoorbeeld `school` voor `school.zportal.nl`) en gebruik een partner-autorisatiecode van de Zermelo-beheerder. Spaties in een numerieke code worden automatisch verwijderd. De partnercode is eenmalig. De app wisselt hem in en bewaart de token uitsluitend op de lokale server in `~/.zermelo-rooster/connection.json`, met beperkte bestandsrechten. De token staat niet in de browser en het rooster wordt niet opgeslagen. Ontkoppelen verwijdert het lokale bestand; een token intrekken doe je in Zermelo.

De app probeert persoonlijke koppelcodes op dezelfde manier in te wisselen. Als `liveschedule` toegang weigert, probeert de app `/api/v3/appointments` met de leerlingcode. Deze route is met een persoonlijke Merletcollege-koppeling getest. Het `user`-filter is door Zermelo echter als niet-ondersteund gedocumenteerd en kan veranderen. De app controleert of de leerling bij elke teruggegeven afspraak hoort; de beschikbaarheid hangt af van de rechten van het account.

Kies voor een partnerkoppeling onder **Instellingen** in de footer een beschikbaar roosterproject; de app haalt deze op via `/api/partners/~me`. Bij persoonlijke toegang kan de projectlijst niet beschikbaar zijn en kun je het project doorgaans leeg laten. Bij een leerlingnummer van tien cijfers haalt de app het rooster automatisch op; andere leerlingcodes kun je handmatig opvragen. Rechten op de leerling en de gevraagde velden zijn vereist. Als beide roosterroutes de toegang weigeren, meldt de app dat het rooster niet gevonden kan worden of dat je geen rechten hebt.

Kies in de kalender een datum om de bijbehorende week te selecteren. Na het ophalen klapt de zoekopdracht in; met **Week terug** en **Week verder** bekijk je dezelfde leerling in een andere week. In de huidige week springt het rooster naar de huidige of eerstvolgende niet-uitgevallen afspraak. Bij een andere week begint het overzicht bovenaan. Lokalen worden duidelijk naast de afspraken getoond.

Na standaard 10 seconden zonder activiteit verdwijnt het rooster of de foutmelding en keert de app terug naar de invoer. Bij **Instellingen** kun je dit aanpassen van 5 tot 300 seconden en de appversie bekijken. Met **Volgende leerling** in de header kan teruggaan ook direct. Het leerlingnummer wordt gewist en de huidige week geselecteerd; een gekozen roosterproject blijft behouden.

Een barcodescanner die als toetsenbord een leerlingnummer van tien cijfers doorgeeft, kan direct worden gebruikt; een afsluitende Enter is toegestaan. Het leerlingcodeveld krijgt bij de start en na een reset automatisch de focus. Scan wanneer geen ander invoerveld actief is, of selecteer het leerlingcodeveld om daarin te scannen. Zonder pasje opent **Geen pasje?** een numeriek aanraaktoetsenbord; na tien cijfers wordt het rooster automatisch opgehaald.

De app start standaard in het Nederlands. Kies onderaan bij de taalkeuze Nederlands of Engels. De taal, wachttijd en het roosterproject worden lokaal op de server opgeslagen in `~/.zermelo-rooster/settings.json` en blijven na een herstart behouden. Ontkoppelen wist het gekozen roosterproject. Roosterinhoud en eventuele foutdetails van Zermelo zelf blijven in hun oorspronkelijke taal. De appteksten en vertalingen staan in `src/shared/i18n.ts`.

De app luistert alleen op `127.0.0.1` en is bedoeld voor één lokale gebruiker. Het tokenbestand is niet versleuteld; gebruik de app daarom niet op een gedeeld account en beveilig je computer.

## Testen

`npm test` bouwt de app en voert de tests uit.

Bronnen: [authenticatie en autorisatie](https://docs.zportal.nl/docs/authentication_and_authorization.html), [liveschedule](https://docs.zportal.nl/docs/liveschedule.html), [appointments](https://docs.zportal.nl/docs/appointments.html), [API-formaat](https://docs.zportal.nl/docs/de_zermelo_api.html).
