# Datenschutz der Yuva-Apps

Die Yuva-Apps für iOS und Android sind Clients eines einzigen Yuva-Servers: dessen, bei dem Sie sich anmelden.
Es gibt kein Tracking: keine Analyse, keine Absturzberichte, keine Werbung und kein Konto bei uns außer dem auf
diesem Server.

## Was die App auf Ihrem Telefon speichert

| Was | Wo und wie lange |
|---|---|
| Anmelde-Tokens und der Schlüssel, der Ihre Benachrichtigungen öffnet | Im iOS-Schlüsselbund, nur auf diesem Gerät, oder mit einem Schlüssel des Android Keystore verschlüsselt. Bis Sie sich abmelden. |
| Ihre Arbeitsbereiche: Serveradresse, Name des Arbeitsbereichs, Ihr Name, Ihre E-Mail-Adresse, Rolle und Zahl der Ungelesenen | Im privaten Speicher der App, bis Sie sich abmelden. |
| Geöffnete Unterhaltungen mit Namen, Adressen und Nachrichten sowie Namen Ihres Teams, Posteingänge, Labels und Textbausteine | Im privaten Speicher der App, bis zu 30 Tage. |
| Geöffnete Dateien | Im Cache der App, bis zum nächsten Start der App. **Cache leeren** in den Einstellungen entfernt sie und die Unterhaltungen früher. |
| Noch nicht gesendete Antworten, Notizen und Entwürfe samt Dateien | Im privaten Speicher der App, bis sie gesendet oder gelöscht sind oder Sie sich abmelden. |

Nichts davon gelangt in das Backup des Telefons. Beim Abmelden wird es gelöscht. Melden Sie sich ab, bevor Sie
die App löschen: Ein iPhone kann die Anmeldung im Schlüsselbund behalten, bis die App wieder installiert wird.

## Wohin Daten gehen

| An | Was |
|---|---|
| Ihren Yuva-Server | Alles, was Sie lesen und schreiben, Ihre Anmeldung, den Namen Ihres Geräts und für Benachrichtigungen dessen Push-Token und Schlüssel sowie Ihre Änderungen in den Einstellungen samt einem gewählten Foto. Verantwortlich für diese Daten ist, wer den Server betreibt. |
| Ein Push-Relay, dann Apple oder Google | Bei eingeschalteten Benachrichtigungen: Push-Token, ID der App und die Benachrichtigung, so verschlüsselt, dass nur Ihr Telefon sie lesen kann. Das Relay sieht außerdem die Adresse des Servers, Größe und Zeit. |
| Google (Android) | Firebase Cloud Messaging gibt dem Telefon seine Push-Adresse. Die App kontaktiert es erst, nachdem Sie Benachrichtigungen erlaubt haben. |
| Die Absender einer E-Mail | Nur wenn Sie **Bilder laden** wählen: Ihr Server erfährt dann, dass die E-Mail geöffnet wurde. |

Ein Link, den Sie öffnen, geht an Ihren Browser. Nichts wird verkauft oder für Werbung weitergegeben.

## Berechtigungen

| Berechtigung | Wozu |
|---|---|
| Benachrichtigungen | Um Sie über neue Nachrichten zu informieren. Freiwillig. |
| Kamera (iOS) | Um ein Foto aufzunehmen und anzuhängen. Erst gefragt, wenn Sie das tun. |

Fotos und Dateien wählen Sie mit der Auswahl des Systems; die App sieht nur, was Sie auswählen.

## Ihre Daten löschen

Beim Abmelden wird entfernt, was die App zu diesem Arbeitsbereich speichert. Ihr Konto und Ihre Nachrichten
liegen auf dem Server: **Konto löschen** in den Einstellungen der App öffnet die Kontoseite des Servers, wo Sie es löschen; Sie können sich auch an den Betreiber wenden.

Mehr: [Mitglieds-Apps](member-apps.md).
