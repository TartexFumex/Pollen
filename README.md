# Pollen

**Pollen** est une appli web (PWA) qui estime votre **temps de suivi** avec la voiture de devant, uniquement avec la **caméra arrière** et le **GPS** du téléphone. Elle vous aide à respecter la **règle des 2 secondes**.

Votre copilote, c'est Pollen, une petite abeille dont l'humeur suit votre distance :

| Humeur | Temps de suivi |
| --- | --- |
| Gentille | 2 s ou plus |
| Inquiète | entre 1 et 2 s |
| Dard sorti | moins de 1 s |
| Endormie | véhicule à l'arrêt |

> **Sécurité** — Pollen donne une **estimation indicative**. Elle ne remplace ni votre vigilance ni votre jugement, et peut se tromper (lumière, pluie, virages, véhicules hors norme…). Installez et réglez le téléphone **avant** de partir, sur un support fixe. **Ne manipulez jamais le téléphone en conduisant.** Respectez le Code de la route.

## Fonctionnalités

- **Détection des véhicules dans le navigateur** avec TensorFlow.js et le modèle COCO-SSD `lite_mobilenet_v2`.
- **Distance estimée** de deux façons : par la largeur apparente du véhicule (~1,8 m) et par la hauteur du téléphone et la ligne d'horizon.
- **Vitesse GPS** pour convertir la distance en temps de suivi.
- **Voix** (Web Speech) pour les annonces.
- **Vibration et bip** en zone rouge.
- **Écran toujours allumé** (Wake Lock).
- **Historique local** des trajets (IndexedDB).
- **Mode démo** sans caméra, pour découvrir l'appli.
- **PWA installable** qui fonctionne **hors ligne** (le modèle est mis en cache dès la première visite).

## Utilisation

1. Sur le téléphone, ouvrez **https://tartexfumex.github.io/Pollen/** (HTTPS obligatoire pour la caméra et le GPS).
2. Menu du navigateur → **« Ajouter à l'écran d'accueil »**.
3. Fixez le téléphone sur un support, caméra arrière vers la route.
4. **Calibrez** (hauteur du téléphone, horizon).
5. **Démarrez**, puis ne touchez plus au téléphone.

## Technique

- **React 19** + **TypeScript**, compilé avec **Vite**
- **vite-plugin-pwa** (Workbox) : manifeste, service worker, cache hors ligne, mise à jour automatique
- **TensorFlow.js** + **COCO-SSD** `lite_mobilenet_v2` (paquets npm intégrés au bundle)
- API du navigateur : **Web Speech**, **Geolocation**, **Wake Lock**, **IndexedDB**

## Développement

```sh
npm install
npm run dev       # http://localhost:5173/Pollen/
npm run build     # génère dist/
npm run preview   # sert dist/ en local
npm test          # tests unitaires (Vitest)
npm run test:e2e  # tests de bout en bout (Playwright, mobile et ordinateur)
```

Avant le premier `npm run test:e2e`, installer le navigateur : `npx playwright install chromium`.
Les tests unitaires (`test/`) couvrent le calcul de distance, le choix de la voiture de devant, le calibrage, la simulation du mode démo, les formats et le stockage. Les tests de bout en bout (`e2e/`) jouent un trajet complet en mode démo dans un vrai navigateur.

La caméra fonctionne sur `localhost`. Pour tester sur un téléphone, `npm run dev -- --host` expose le serveur sur le réseau local, mais la caméra exige HTTPS : préférez le site déployé.

## Fichiers

```
index.html             point d'entrée Vite
vite.config.ts         config Vite + PWA (base /Pollen/, cache Workbox)
src/main.tsx           démarrage React
src/App.tsx            application et navigation entre écrans
src/screens/*.tsx      écrans
src/components/*.tsx   composants (dont l'abeille Pollen)
src/lib/*.ts           détection, calcul, stockage IndexedDB, voix,
                       dessin de Pollen, formatage, types
public/icons/          icônes de l'appli
test/                  tests unitaires (Vitest)
e2e/                   tests de bout en bout (Playwright)
.github/workflows/     déploiement (deploy.yml) et CI des PR (ci.yml) :
                       types, tests unitaires, build, tests de bout en bout
```

## Déploiement

Automatique via **GitHub Actions** à chaque push sur `main` (`.github/workflows/deploy.yml` : tests, build, tests de bout en bout puis publication de `dist/`).

Une seule fois : **Settings → Pages → Source : « GitHub Actions »**.

Le service worker est régénéré à chaque build et se met à jour tout seul (`registerType: 'autoUpdate'`).

## Vie privée

Rien n'est envoyé : les images de la caméra, la position GPS et l'historique **restent sur le téléphone**. Les seuls téléchargements sont l'appli elle-même (TensorFlow.js compris) et les poids du modèle de détection.
