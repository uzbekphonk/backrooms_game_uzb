export const UZ = {
  gameTitle: 'BACKROOMS: OXIRGI CHIQISH',
  gameSubtitle: 'Psixologik qo\'rqinchli omon qolish va hamkorlik o\'yini',
  tagline: 'Sariq devorlar ortida hech kim sizni eshitmaydi.',

  // Navigation & Auth
  nav: {
    home: 'BOSH SAHIFA',
    login: 'KIRISH',
    register: 'RO\'YXATDAN O\'TISH',
    logout: 'CHIQISH',
    profile: 'PROFIL',
    settings: 'SOZLAMALAR',
    back: 'ORQAGA',
  },

  auth: {
    loginTitle: 'HISOBGA KIRISH',
    registerTitle: 'YANGI HISOB YARATISH',
    username: 'Foydalanuvchi nomi',
    displayName: 'O\'yindagi ism',
    password: 'Parol',
    confirmPassword: 'Parolni tasdiqlang',
    loginBtn: 'KIRISH',
    registerBtn: 'RO\'YXATDAN O\'TISH',
    guestBtn: 'MEHMON SIFATIDA KIRISH',
    noAccount: 'Hisobingiz yo\'qmi?',
    hasAccount: 'Hisobingiz bormi?',
    errorEmpty: 'Barcha maydonlarni to\'ldiring.',
    errorPasswordMismatch: 'Parollar mos kelmadi.',
    authSuccess: 'Muvaffaqiyatli kirildi.',
  },

  // Main Menu
  menu: {
    newGame: 'YANGI O\'YIN',
    singleplayer: 'YAKKA O\'YIN',
    multiplayer: 'DO\'STLAR BILAN O\'YNASH',
    createRoom: 'XONA YARATISH',
    joinRoom: 'XONAGA QO\'SHILISH',
    publicMatch: 'OCHIQ O\'YIN TOPISH',
    settings: 'SOZLAMALAR',
    profile: 'O\'YINCHI PROFILI',
    exit: 'O\'YINDAN CHIQISH',
    selectLevel: 'QAVATNI TANLANG',
    selectDifficulty: 'QIYINCHILIK DARAJASI',
    startMission: 'QAVATGA TUSHISH',
  },

  difficulty: {
    normal: 'ODDIY',
    hard: 'QIYIN',
    nightmare: 'DAHSHAT',
    normalDesc: 'Muvozanatli tahdid, yetarli batareya va tibbiy qutilar.',
    hardDesc: 'Tezkor yirtqichlar, kam batareya va kuchliroq zarba.',
    nightmareDesc: 'Shafqatsiz ta\'qib, cheklangan resurslar va o\'ta sezgir eshitish.',
  },

  // Multiplayer & Lobby
  lobby: {
    title: 'KO\'P O\'YINCHILI XONA',
    privateRoom: 'MAXFIY XONA',
    publicRoom: 'OCHIQ XONA',
    roomCode: 'XONA KODI',
    enterCode: '6 belgili xona kodini kiriting',
    copyCode: 'KODNI NUSXALASH',
    copied: 'Nusxalandi!',
    players: 'O\'YINCHILAR',
    ready: 'TAYYOR',
    notReady: 'TAYYOR EMAS',
    toggleReady: 'TAYYOR HOLATINI ALMASHTIRISH',
    startGame: 'O\'YINNI BOSHLASH',
    leaveRoom: 'XONADAN CHIQISH',
    hostBadge: 'BOSHQARUVCHI',
    chatPlaceholder: 'Xabar yozing...',
    send: 'YUBORISH',
    waitingPlayers: 'O\'yinchilar kutilmoqda (1–4 nafar)...',
    connecting: 'Serverga ulanilmoqda...',
    connectionError: 'Server bilan aloqa uzildi. Yakka o\'yin rejimida o\'ynashingiz mumkin.',
    needAllReady: 'Barcha o\'yinchilar tayyor bo\'lishi kerak.',
  },

  // Settings
  settings: {
    title: 'SOZLAMALAR',
    graphics: 'GRAFIKA',
    audio: 'OVOZ',
    controls: 'BOSHQARUV',
    preset: 'Grafika sifati',
    presets: {
      low: 'Past (30+ FPS)',
      medium: 'O\'rta',
      high: 'Yuqori (60 FPS)',
      ultra: 'Maksimal',
    },
    shadows: 'Realistik soyalar',
    postProcessing: 'Kinematik rang va VHS effekti',
    particles: 'Atrof-muhit zarrachalari',
    fov: 'Ko\'rish burchagi (FOV)',
    sensitivity: 'Sichqoncha sezgirligi',
    invertY: 'Y o\'qini teskari qilish',
    masterVolume: 'Umumiy ovoz',
    sfxVolume: 'Effektlar ovozi',
    ambientVolume: 'Muhit va musiqa',
    save: 'SAQLASH',
    reset: 'ASL HOLIGA QAYTARISH',
    savedMsg: 'Sozlamalar saqlandi.',
  },

  // Profile
  profile: {
    title: 'O\'YINCHI PROFILI',
    gamesPlayed: 'O\'ynalgan o\'yinlar',
    escapes: 'Muvaffaqiyatli qochishlar',
    deaths: 'Halokatlar',
    revives: 'Qutqarilgan sheriklar',
    bestTime: 'Eng tez vaqt',
    noRecord: 'Hali qayd etilmagan',
  },

  // In-game HUD & Controls
  hud: {
    health: 'SALOMATLIK',
    stamina: 'CHIDAMLILIK',
    battery: 'CHIROQ QUVVATI',
    objectives: 'ASOSIY VAZIFALAR',
    interact: '[E] O\'zaro ta\'sir',
    hide: '[E] Yashirinish',
    exitHide: '[E] Chiqish',
    revive: '[E] Sherikni qutqarish (ushlab turing)',
    locked: 'QULFLANGAN',
    hidingWarning: 'YASHIRINDINGIZ — QIMIRLAMANG',
    underwater: 'SUV OSTIDASIZ — NAFASNI TEJANG',
    clickToLock: 'O\'YINGA QAYTISH UCHUN EKRANGA BOSING',
    tutorialKeys:
      'WASD: Yurish | SHIFT: Yugurish | CTRL: Egilish | SPACE: Sakrash | F: Chiroq | E: Ta\'sir | TAB: Sumka | ESC: Pauza',
    dangerClose: 'NIMADIR JUDA YAQIN...',
    downed: 'YARALANDINGIZ! Sherigingiz yordamini kuting...',
    countdownTitle: 'TIZIM QULASHIGA QOLGAN VAQT',
  },

  // Inventory
  inventory: {
    title: 'SUMKA (6 BO\'LMA)',
    emptySlot: 'Bo\'sh',
    use: 'ISHLATISH',
    read: 'O\'QISH',
    drop: 'TASHLASH',
    close: 'YOPISH (TAB)',
    full: 'Sumkada bo\'sh joy yo\'q!',
    pickedUp: 'Olindi:',
  },

  // Puzzles & Modals
  puzzle: {
    enterCode: 'XAVFSIZLIK KODINI KIRITING',
    submit: 'TASDIQLASH',
    cancel: 'BEKOR QILISH',
    wrongCode: 'Noto\'g\'ri kod!',
    codeAccepted: 'Kod qabul qilindi! Eshik ochildi.',
    needPower: 'Avval elektr tizimini ulang!',
    circuitTitle: 'ELEKTR TAQSIMLASH SHITI',
    circuitConnect: 'Kabelni ulash',
    circuitSolved: 'Elektr tizimi ishga tushdi!',
    valveTitle: 'BOSIM KLAPANLARI KETMA-KETLIGI',
    valveReset: 'Qayta urinish',
    coopTitle: 'IKKI KISHILIK XAVFSIZLIK KALITI',
    coopWaiting: 'Ikkinchi o\'yinchi tugmani bosishi kutilmoqda...',
  },

  // Pause, Death, Victory
  overlay: {
    paused: 'O\'YIN TO\'XTATILDI',
    resume: 'DAVOM ETTIRISH',
    restart: 'QAYTA BOSHLASH',
    quitToMenu: 'BOSH MENYUGA CHIQISH',
    deadTitle: 'SIZ LABIRINTDA HALOK BO\'LDINGIZ',
    deadSubtitle: 'Soya sizni topdi. Qorong\'ulikda hech kim omon qolmaydi.',
    escapedTitle: 'MUVAFFAQIYATLI QOCHISH!',
    escapedSubtitle: 'Siz ushbu qavatdan tirik chiqdingiz.',
    nextLevel: 'KEYINGI QAVATGA O\'TISH',
    timeTaken: 'Sarflangan vaqt',
  },

  // Subtitles / Audio cues
  subtitles: {
    fluorescentHum: '[Lyuminessent chiroq g\'uvillashi]',
    distantFootsteps: '[Uzoqdan og\'ir qadam tovushlari]',
    monsterGrowl: '[Yirtqichning bo\'g\'iq irillashi]',
    doorCreak: '[Eshik g\'ijirlashi]',
    waterDrip: '[Suv tomchilashi]',
    powerOn: '[Elektr generatori ishga tushdi]',
  },

  // Landing Page sections
  landing: {
    heroBadge: 'WEBGL 2.0 • 1–4 O\'YINCHI • TO\'LIQ O\'ZBEK TILIDA',
    playNow: 'HOZIR O\'YNASH',
    watchFeatures: 'QAVATLAR BILAN TANISHISH',
    featuresTitle: 'TO\'RT DAHSHATLI QAVAT',
    mechanicsTitle: 'OMON QOLISH MEXANIKALARI',
    mechanics: [
      {
        title: 'Aqlli Yirtqich Sun\'iy Intellekti',
        desc: 'Ovoz, qadam va chiroq nurini sezuvchi 7 bosqichli ta\'qib tizimi. Devor ortida yashirining va nafas olmang.',
      },
      {
        title: '1–4 O\'yinchi Hamkorligi',
        desc: 'Maxfiy kod orqali do\'stlaringizni taklif qiling, jumboqlarni birga yeching va yaralangan sheriklarni qutqaring.',
      },
      {
        title: 'Haqiqiy 3D Muhit va Fizika',
        desc: 'PBR materiallar, nam gilam, suv osti suzishi, dinamik soyalar va 3D fazoviy qo\'rquv tovushlari.',
      },
    ],
  },
} as const;
