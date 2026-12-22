/* French strings (the reference language: the English dictionary must have the same shape). */

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);

export const fr = {
  common: {
    back: 'Retour',
    cancel: 'Annuler',
    save: 'Enregistrer',
    manualSetup: 'Réglage manuel',
    disclaimer: 'La distance est une estimation. Pollen ne remplace pas ta vigilance : garde les yeux sur la route.',
    /** "86 %" (French puts a space before %) */
    pct: (n: number | string) => `${n} %`,
    zone: { sur: 'Sûr', attention: 'Attention', danger: 'Danger' },
  },

  tabs: {
    nav: 'Navigation principale',
    home: 'Accueil',
    trips: 'Trajets',
    settings: 'Réglages',
  },

  app: {
    tripDeleted: 'Trajet supprimé.',
    undo: 'Annuler',
    setupDoneDrive: 'C’est bon, on roule',
    saveAndStart: 'Enregistrer et démarrer',
    /** Spoken at the end of the trip. */
    spokenRecap: (pct: string) => `${pct} % du trajet en zone sûre.`,
  },

  home: {
    greeting: (evening: boolean): string => (evening ? 'Bonsoir' : 'Bonjour'),
    title: 'Prêt à rouler ?',
    hero: 'Fixe le téléphone derrière le pare-brise, je surveille la route avec toi.',
    start: 'Démarrer le trajet',
    lastTrip: 'Dernier trajet',
    inSafeZone: 'en zone sûre',
    noTripYet: 'aucun trajet encore',
    thisWeek: 'Cette semaine',
    tripWord: (n: number) => plural(n, 'trajet', 'trajets'),
    calibrated: 'Caméra calibrée',
    toCalibrate: 'Caméra à calibrer',
    redoHint: 'Refaire si tu changes de support',
    calibrateHint: '30 secondes, à faire une fois le téléphone fixé',
    redo: 'Refaire',
    calibrate: 'Calibrer',
  },

  install: {
    title: 'Installer Pollen',
    text: "Une icône sur l'écran d'accueil, en plein écran et même sans réseau.",
    step1: ['Touche le bouton', 'Partager', 'en bas de Safari (en haut sur iPad).'],
    step2: ['Choisis', "Sur l'écran d'accueil", '(fais défiler la liste si besoin).'],
    step3: ['Touche', 'Ajouter', ': Pollen apparaît avec tes applis.'],
    later: 'Plus tard',
    install: 'Installer',
    how: 'Comment faire ?',
  },

  trips: {
    title: 'Trajets',
    emptyTitle: 'Pas encore de trajet',
    emptyText: "Lance un trajet depuis l'accueil, ton bilan s'affichera ici.",
    count: 'Trajets',
    meanSafe: 'Zone sûre en moyenne',
    stings: (n: number) => `${n} ${plural(n, 'coup', 'coups')} de dard`,
    demo: 'démo',
  },

  recap: {
    title: 'Trajet terminé',
    demoNote: 'Trajet de démonstration (simulé).',
    tooShort: 'Trajet trop court pour un bilan, on se rattrape au prochain.',
    great: 'Bravo ! Presque tout le trajet en zone sûre.',
    good: "Pas mal ! Garde un peu plus d'écart et c'est parfait.",
    bad: 'On fera mieux au prochain, je compte sur toi.',
    ofTimeSafe: ' du temps en zone sûre',
    duration: 'Durée',
    meanGap: 'Écart moyen',
    stings: 'Coups de dard',
    closeCalls: 'Moments trop près',
    noCloseCalls: 'Aucun moment trop près. Bien joué !',
    delete: 'Supprimer ce trajet',
    confirmDelete: "Supprimer ce trajet de l'historique ?",
    deleteYes: 'Supprimer',
    keep: 'Garder',
    done: 'Terminer',
  },

  map: {
    zone: { sur: 'sûre', attention: 'attention', danger: 'danger', arret: 'arrêt' },
    inZone: (dist: string, zone: string) => `${dist} en zone ${zone}`,
    /** Accessible name of the map. */
    label: (total: string, towns: string[], parts: string[]) =>
      `Tracé du trajet, ${total}${towns.length ? `, en passant par ${towns.join(', ')}` : ''}${parts.length ? ` : ${parts.join(', ')}` : ''}.`,
    via: (towns: string[]) => `Via ${towns.join(', ')}`,
    start: 'Départ',
    end: 'Arrivée',
    tooClose: (dist: string) => `${dist} trop près`,
  },

  drive: {
    sub: {
      dodo: ['à l’arrêt', 'objectif 2 s'],
      wait: ['en attente', 'du GPS'],
      noLead: ['aucune voiture', 'devant'],
      gap: ['d’écart', 'objectif 2 s'],
    },
    offline: 'Hors ligne',
    autoCalibHint: 'Pollen mesure la hauteur du téléphone et ta voie en suivant les voitures',
    autoCalib: (pct: string) => `Réglage auto ${pct} %`,
    tilted: 'Téléphone penché',
    night: 'Nuit',
    nightHint: 'Il fait nuit : Pollen repère aussi la voiture de devant à ses feux arrière',
    demo: 'Démo',
    fps: (n: string) => `${n} img/s`,
    scenarios: 'Scénario de démo',
    scenario: { auto: 'Auto', sur: 'Sûr', attention: 'Attention', danger: 'Danger' },
    legend: ['Danger · 1 s', 'Attention · 2 s', 'Sûr'],
    stop: 'Arrêter le trajet',
    mute: 'Couper la voix',
    unmute: 'Réactiver la voix',
  },

  /** Driving engine messages (Pollen's speech bubble, voice, status). */
  engine: {
    wait: "J'attends le signal GPS…",
    dodo: "À l'arrêt. Je fais une petite sieste.",
    surLead: 'Parfait, on butine tranquille.',
    surFree: 'Route dégagée, je surveille.',
    attention: 'Hmm… lève un peu le pied.',
    danger: 'Trop près ! Recule, sinon je pique.',
    // Spoken phrases: fewer than 6 words.
    spoken: {
      start: 'On décolle, je surveille !',
      sur: 'Parfait, on butine.',
      attention: 'Lève un peu le pied.',
      danger: 'Trop près, recule !',
    },
    noCamera: 'Caméra indisponible : je passe en mode démo.',
    loading: 'Je charge mes yeux… (détection des voitures)',
    noDetector: "Détection indisponible (ouvre l'appli une fois avec du réseau). Mode démo.",
  },

  pollen: {
    sur: 'Pollen sourit',
    attention: 'Pollen s’inquiète',
    danger: 'Pollen sort son dard',
    dodo: 'Pollen fait une sieste',
  },

  settings: {
    title: 'Réglages',
    name: 'Ton prénom',
    namePlaceholder: 'Pour te saluer',
    language: 'Langue',
    languageAuto: 'Automatique (langue du navigateur)',
    toggles: {
      voice: 'Voix de Pollen',
      vibrate: 'Vibration en zone rouge',
      beep: 'Bip en zone rouge',
      demo: 'Mode démo (sans caméra ni GPS)',
    },
    demoNote: "Le mode démo simule un trajet pour essayer l'appli à la maison, sans caméra ni GPS.",
    calibration: 'Calibrage',
    notInstalled: 'Caméra pas encore installée.',
    autoLearned: (height: string, fov: string) => `Automatique. Hauteur apprise ${height} m · champ ${fov}°.`,
    autoLearning: 'Automatique. Hauteur et voie en cours d’apprentissage pendant tes premiers trajets.',
    manual: (fov: string, height: string) => `Manuel. Champ ${fov}° · hauteur ${height} m.`,
    guided: 'Installation guidée',
    data: 'Données',
    tripCount: (n: number) =>
      `${n} ${plural(n, 'trajet enregistré', 'trajets enregistrés')} sur ce téléphone. Rien n'est envoyé.`,
    clear: 'Effacer',
    clearHistory: "Effacer l'historique",
    cleared: 'Historique effacé.',
    offline: 'Hors ligne',
    offlineReady: "Prête hors ligne : l'appli et le modèle de détection sont sur le téléphone.",
    offlineNotReady: "Pas encore prête hors ligne. Ouvre l'appli une fois avec du réseau.",
    about: 'À propos',
  },

  setup: {
    title: 'Installation',
    intro: 'Fixe le téléphone derrière le pare-brise, caméra vers la route, puis suis les indications.',
    demoOn: 'Mode démo activé : l’installation se fait avec la caméra. Désactive le mode démo dans Réglages.',
    noCamera: 'Caméra indisponible. Autorise la caméra pour ce site dans ton navigateur.',
    mainCamera: (label: string) => `Caméra principale choisie${label ? ` (${label})` : ''}.`,
    defaultCamera: 'Caméra arrière par défaut : vérifie que ce n’est pas l’ultra grand-angle.',
    openingCamera: 'Ouverture de la caméra…',
    focusPending: 'Réglage de la mise au point…',
    focusLocked: 'Mise au point verrouillée sur la route.',
    focusAimed: 'Mise au point automatique, visée sur la route.',
    focusUnsupported:
      'Ce téléphone ne laisse pas régler la mise au point : cadre le moins possible de tableau de bord.',
    dash: 'Tableau de bord visible',
    dashNone: 'non',
    dashIgnored: 'Zone ignorée',
    dashNote: 'Si la caméra voit le tableau de bord, monte la zone grisée jusqu’à le recouvrir : Pollen l’ignorera.',
    level: 'Téléphone bien droit.',
    tilted: (deg: string, right: boolean) =>
      `Téléphone penché de ${deg}° vers ${right ? 'la droite' : 'la gauche'} : redresse-le.`,
    horizonOk: 'Horizon bien placé : on voit la route et les voitures loin devant.',
    horizonLow: 'La caméra regarde trop vers le sol : redresse le haut du téléphone.',
    horizonHigh: 'La caméra regarde trop vers le ciel : penche un peu le haut du téléphone vers l’avant.',
    enableSensorsHint: 'Active les capteurs d’inclinaison pour placer l’horizon tout seul.',
    noSensors: 'Capteurs d’inclinaison indisponibles : l’horizon restera à sa valeur par défaut.',
    enableSensors: 'Activer les capteurs',
    autoNote:
      'Ensuite, pendant les premières minutes de route, je mesure moi-même la hauteur du téléphone et le milieu de ta voie en suivant les voitures de devant. Le champ de la caméra est réglé pour une caméra principale standard ; pour plus de précision, mesure-le avec une voiture garée dans le réglage manuel.',
    continueAnyway: 'Continuer quand même',
    horizon: 'Horizon',
  },

  calib: {
    autoWarning:
      'Tu es en calibrage automatique. Enregistrer ici passe en réglage manuel : l’horizon et la hauteur ne seront plus mesurés tout seuls.',
    intro:
      'Fixe le téléphone derrière le pare-brise, caméra vers la route. Aligne la ligne pointillée horizontale sur l’horizon et la verticale sur le milieu de ta voie.',
    horizon: 'Horizon',
    demoPreview: 'Mode démo : aperçu simulé.',
    noCameraPreview: 'Caméra indisponible : aperçu simulé. Tu peux quand même régler les valeurs.',
    horizonLine: 'Ligne d’horizon',
    lane: 'Milieu de la voie',
    height: 'Hauteur du téléphone',
    heightNote: 'Environ 1,2 m dans une citadine, 1,5 m dans un SUV.',
    fov: 'Champ de la caméra',
    fovNote: 'Mesuré sur le grand côté de l’image. Environ 69° pour la caméra principale de la plupart des téléphones.',
    measureTitle: 'Mesurer avec une voiture garée',
    measureNote: 'Place-toi derrière une voiture garée, à une distance que tu connais (par exemple 10 m), puis mesure.',
    knownDistance: 'Distance réelle (m)',
    measure: 'Mesurer',
    badDistance: 'Indique une distance entre 2 et 60 m.',
    loading: 'Je charge mes yeux…',
    noCar: 'Je ne vois pas de voiture dans l’axe. Recadre et réessaie.',
    measured: (fov: string) => `Champ mesuré : ${fov}°. Pense à enregistrer.`,
    noDetector: 'Détection indisponible. Ouvre l’appli une fois avec du réseau.',
    backToAuto: 'Revenir au calibrage automatique',
  },
};

export type Messages = typeof fr;
