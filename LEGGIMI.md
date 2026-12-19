# Calendario impegni: come metterlo online gratis

Il sito è fatto di file semplici (niente da compilare):

| File | Cosa contiene |
|---|---|
| `index.html` | la pagina |
| `style.css` | l'aspetto |
| `app.js` | il funzionamento |
| `config.js` | il collegamento al tuo database Firebase (da compilare) |
| `firestore.rules` | chi può leggere e scrivere (da copiare in Firebase) |
| `sw.js` | la copia del sito nel browser, per aprirlo anche offline |
| `manifest.webmanifest`, `icon-*.png` | nome e icona quando lo aggiungi alla schermata Home |

Servono due servizi gratuiti:

- **GitHub Pages** ospita la pagina.
- **Firebase** (di Google) salva gli impegni online, fa entrare le persone con il loro account Google e mostra il calendario solo a chi hai invitato.

Non serve una carta di credito. Il piano gratuito di Firebase (Spark) ha limiti giornalieri di letture e scritture molto più alti di quanto serva a un calendario di famiglia o di un piccolo gruppo.

Ci vogliono circa 20 minuti la prima volta.

> Puoi provare il calendario anche subito, senza Firebase: finché `config.js` contiene `null`, funziona in "modalità locale" e salva gli impegni solo nel browser che stai usando.

---

## 1. Crea il database su Firebase

1. Vai su <https://console.firebase.google.com> ed entra con il tuo account Google.
2. **Crea un progetto** (Add project / Crea un progetto). Dagli un nome, per esempio `calendario-famiglia`. Google Analytics non serve: puoi disattivarlo.
3. **Attiva l'accesso con Google**
   - Nel menu a sinistra: *Build › Authentication* → *Get started*.
   - Scheda *Sign-in method* → *Google* → attiva → scegli la tua email di assistenza → *Save*.
4. **Crea il database**
   - *Build › Firestore Database* → *Create database*.
   - Scegli una località in Europa (per esempio `europe-west8`, Milano, o `eur3`).
   - Scegli **production mode** (modalità produzione).
5. **Collega il sito al progetto**
   - Clicca l'ingranaggio ⚙ in alto a sinistra → *Project settings*.
   - In basso, sotto *Your apps*, clicca l'icona web `</>`.
   - Dai un nome all'app (per esempio `calendario`). *Firebase Hosting* non serve.
   - Firebase ti mostra un blocco `const firebaseConfig = { ... }`. Copia solo la parte tra le graffe `{ ... }`.
   - Apri `config.js` e sostituisci `null` con quello che hai copiato, così:

     ```js
     export const firebaseConfig = {
       apiKey: "AIza...",
       authDomain: "calendario-famiglia.firebaseapp.com",
       projectId: "calendario-famiglia",
       storageBucket: "calendario-famiglia.appspot.com",
       messagingSenderId: "1234567890",
       appId: "1:1234567890:web:abcdef"
     };
     ```

     Questi valori non sono segreti: possono stare in un sito pubblico. A proteggere i dati sono le regole del passo successivo.
6. **Imposta le regole di sicurezza** (passo importante)
   - Apri `firestore.rules` e sostituisci `LA_TUA_EMAIL@gmail.com` con la tua email Google, tutta in minuscolo.
   - In Firebase: *Firestore Database › Rules*. Cancella tutto, incolla il contenuto del file e premi *Publish*.
   - Nel file che caricherai su GitHub puoi lasciare `LA_TUA_EMAIL@gmail.com`: le regole che contano sono quelle pubblicate in Firebase, e così la tua email non finisce nel sito pubblico.

## 2. Metti il sito su GitHub Pages

1. Crea un account gratuito su <https://github.com>, se non l'hai già.
2. In alto a destra: **+ › New repository**.
   - Nome: per esempio `calendario`.
   - Visibilità: **Public**. GitHub Pages gratuito richiede un repository pubblico. I dati non sono nel repository, quindi restano privati.
   - Premi *Create repository*.
3. Nella pagina del repository: **Add file › Upload files**. Trascina tutti i file di questa cartella e premi *Commit changes*.
4. **Settings › Pages**
   - In *Source* scegli *Deploy from a branch*.
   - Come branch scegli `main` e la cartella `/ (root)`, poi premi *Save*.
5. Dopo un minuto il sito è online a un indirizzo come `https://tuonome.github.io/calendario/`. Lo trovi in cima a *Settings › Pages*.

## 3. Autorizza l'indirizzo del sito in Firebase

In Firebase: *Authentication › Settings › Authorized domains* → *Add domain* → scrivi `tuonome.github.io`, senza `https://` e senza `/calendario`.

Senza questo passo l'accesso con Google non funziona e il sito ti avvisa con un messaggio.

## 4. Primo accesso e inviti

1. Apri il sito ed entra con **la stessa email** che hai scritto nelle regole. Diventi il proprietario.
2. Apri **Persone e impostazioni**:
   - in *Persone* aggiungi le persone a cui assegnare gli impegni (te, i figli, i colleghi; non serve che abbiano un account);
   - in *Chi può aprire il calendario* scrivi gli indirizzi Google di chi deve vederlo e modificarlo.
3. Manda a queste persone il link del sito. Entreranno con il loro account Google.

Chi apre il sito senza essere stato invitato vede solo un messaggio che gli chiede di farsi invitare.

## Portare i dati dalla versione su claude.ai

Nella versione su claude.ai apri *Persone e festività* e premi **Copia backup**. Poi:

1. Nel sito nuovo apri *Persone e impostazioni › Backup*.
2. Incolla il testo nella casella.
3. Premi *Importa*.

## Backup

In *Persone e impostazioni › Backup* puoi:

- **Scarica backup**: scarica un file `.json` con tutti gli impegni, le persone e le feste;
- **Importa da file**: lo reimporta.

Conviene scaricarne uno ogni tanto.

## Usarlo offline

Dopo il primo accesso con la connessione, il calendario funziona anche offline su quel dispositivo:

- si apre anche senza connessione, con l'ultima copia degli impegni;
- puoi aggiungere, modificare e spuntare impegni: restano salvati nel dispositivo anche se chiudi la pagina;
- appena torna la connessione le modifiche partono da sole;
- in alto il pallino diventa giallo e dice "Offline · 2 modifiche in attesa" finché non sono state inviate, poi torna verde con "salvato online".

Se due persone modificano lo stesso impegno mentre una delle due è offline, resta la modifica arrivata per ultima.

Il primo accesso con Google richiede la connessione.

**Sul telefono come un'app**

- iPhone: apri il sito in Safari › Condividi › **Aggiungi alla schermata Home**.
- Android: apri il sito in Chrome › menu ⋮ › **Aggiungi a schermata Home** (oppure **Installa app**).

## Modifiche future

Per cambiare qualcosa, modifica il file su GitHub (apri il file → matita ✏ → *Commit changes*). Il sito si aggiorna da solo in circa un minuto.
