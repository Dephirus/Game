# Le avventure di Tommy e Melly

Due applicazioni Android installabili (**APK**) completamente **offline** pensate per bambini di 6-7 anni e per i loro genitori:

1. **`Le avventure di Tommy e Melly`** (`game-app/`, package `it.tommymelly.avventure`)
   - **Schermata iniziale** verticale con i ritratti personalizzati di Tommy e Melly, i record locali salvati sul telefono, indicatore del tempo rimasto oggi, controllo audio e tasto Area Genitori (`🔒`).
   - **Gioco Tommy — Laboratorio Robotico 3D** (Three.js): corsa infinita 3D da dietro su 3 corsie in un laboratorio futuristico dove si costruiscono robot, capelli a punta con scintille elettriche, scarpe stile Sonic, microchip da raccogliere, **3 batterie** (3 errori poi Game Over) e 5 bonus (*Calamita, Scudo energetico, Rallentatore, Chip x2, Batteria extra*).
   - **Gioco Melly — Prato Magico degli Animaletti** (Canvas 2D): Melly avventuriera super fashion si muove liberamente seguendo il dito per raccogliere gattini, cagnolini, coniglietti, panda e koala evitando nuvolette temporalesche e cespugli spinosi (**3 cuoricini**), con **Unicorni Magici** come bonus speciali (*Calamita magica, Scudo arcobaleno, Punti x2, Cuoricino extra*).
   - **Regola dei turni**: di default massimo **3 partite consecutive** (indipendentemente da Tommy o Melly), poi compare il messaggio di passare il telefono al fratellino o alla sorellina e il gioco appena usato si blocca finché l'altro non gioca il proprio turno.

2. **`Genitori - Tommy e Melly`** (`parent-app/`, package `it.tommymelly.genitori`)
   - App separata protetta da **PIN Genitori** (predefinito `1234`, personalizzabile dentro l'app).
   - Permette di modificare in qualsiasi momento **anche offline**:
     - Numero massimo di partite consecutive prima di cambiare turno (`1..15` o `Illimitate`).
     - Tempo massimo di utilizzo giornaliero in **ore e minuti** (o `Illimitato`).
     - Azioni rapide per oggi: `+15 min`, `+30 min`, oppure `Azzera oggi & turni`.
   - **Sincronizzazione 100% offline**:
     - **Stesso telefono**: pulsante *"Applica subito su questo telefono"* (invia un deep-link firmato `tommymelly://apply?code=...`).
     - **Due telefoni diversi (senza internet)**: genera un **codice sicuro firmato a 10 cifre** (`XXXXX-XXXXX`) da digitare nell'icona `🔒 Area Genitori` del gioco.

## APK pronti da installare

Gli APK compilati si trovano nella cartella `releases/`:
- `releases/LeAvventureDiTommyEMelly.apk`
- `releases/GenitoriTommyEMelly.apk`

## Compilazione locale

```bash
# 1. Compila le web app
npm run build:all

# 2. Sincronizza e compila APK del gioco
cd game-app && npx cap sync android && ./android/gradlew -p android assembleDebug

# 3. Sincronizza e compila APK genitori
cd ../parent-app && npx cap sync android && ./android/gradlew -p android assembleDebug
```
