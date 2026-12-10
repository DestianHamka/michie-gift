/*
 * ============================================================================
 *  A little gift for Michie — configuration
 * ============================================================================
 *  Everything personal lives here. Edit the values below and reload the page.
 *  This file is intentionally dependency-free and loaded before app.js.
 * ============================================================================
 */

const CONFIG = {
  /*
   * Public URL for the live gift. The QR code uses this value so scanning
   * always opens the Netlify site, even when the page is opened locally.
   */
  siteUrl: "https://michie-gift.netlify.app/",

  /*
   * Birthday Gift lock.
   * The section stays locked until March 8, 2027 (local time) and opens
   * permanently from that date onward.
   */
  birthdayUnlockYear: 2027,
  birthdayMonth: 3,
  birthdayDay: 8,

  // The birthday photo stays inside the Birthday Gift section.
  centerPhotoUrl: "./foto_michie.png",
  centerPhotoCaption: "selamat ulang tahun +1 ya ✨",

  // Dedicated Ian's Message & Song view.
  ianViewIntro:
    "A quiet message and the song that belongs with it — take your time with this one.",
  birthdayIanLead:
    "selamat ulang tahun +1 ya, Michie. Semoga di umur yang baru ini kamu selalu sehat, hati yang tenang, dan semua hal baik yang kamu doakan pelan-pelan ketemu jalannya. I genuinely hope this year treats you gently — good rest, good people, and small daily wins that make everything feel a little lighter.",

  // First-conversation screenshot + the story behind the code "26".
  firstConversationPhoto: "./first_conversation.png",
  firstConversationCaption: "December 26, 2025 — the start of our conversation.",
  firstConversationNote:
    "The code 26 comes from the very first day we talked: December 26, 2025. It marks the beginning of our conversation, which is why the Christmas special message is sealed with that number.",

  // Playful/funny birthday sticky note displayed right under the Polaroid photo
  birthdayPlayfulNote: "Proud of you — keep going at your own pace ✨",

  quizQuestions: [
    {
      question: "How have your days been feeling lately?",
      options: [
        { label: "Pretty busy & productive", score: 2 },
        { label: "Peaceful and steady", score: 2 },
        { label: "A bit overwhelming/tiring", score: 0 },
        { label: "Missing old routines", score: 0 }
      ]
    },
    {
      question: "Have you been taking good care of yourself (eating well & resting)?",
      options: [
        { label: "Yes, doing great!", score: 2 },
        { label: "Trying my best", score: 1 },
        { label: "Honestly, kind of slacking", score: 0 }
      ]
    },
    {
      question: "How's your energy and mood around people lately?",
      options: [
        { label: "Surrounded by good energy", score: 2 },
        { label: "Doing okay on my own", score: 1 },
        { label: "Feeling a little drained/lonely", score: 0 }
      ]
    }
  ],

  quizResultMessages: {
    low: {
      title: "Take It Slow, Michie",
      body: "It's completely okay to feel tired, heavy, or out of sync sometimes. You don't have to rush anything or carry everything all at once. You're stronger than you realize, Michie—give yourself grace, rest when you need to, and trust that brighter, lighter days are ahead."
    },
    mid: {
      title: "You're Doing Better Than You Think",
      body: "It sounds like you're carrying a mix of good days and heavy ones, Michie, and that's completely human. You don't have to have everything figured out at once. Keep checking in with yourself, lean on the people who care, and give yourself credit for showing up even when it's hard."
    },
    high: {
      title: "Love Seeing That Momentum",
      body: "It's really encouraging to hear you're finding your rhythm and moving forward in your own way, Michie. Keep honoring your pace, protecting your peace, and celebrating every quiet win along the way."
    }
  },

  christmasGreeting:
    "Merry Christmas, Michie. Wishing you a season filled with calm moments, genuine warmth, and gentle comfort as this year comes to a close.",

  christmasLetters: [
    {
      title: "Warm Holiday Wish",
      isSpecial: false,
      content:
        "Merry Christmas, Michie. As the year winds down, I hope this season brings you genuine warmth, slow mornings, and the kind of peace you don't have to force. You deserve a holiday that feels light and comfortable."
    },
    {
      title: "Quiet Kindness",
      isSpecial: false,
      content:
        "I don't think you hear this enough, Michie, so here's a reminder: you have a rare way of making ordinary moments feel meaningful just by being yourself. Never lose that quiet kindness and sincerity you carry."
    },
    {
      title: "Permission to Rest",
      isSpecial: false,
      content:
        "If this year took a lot out of you, please give yourself permission to rest without guilt. You don't always have to be the strong one or have everything figured out. Take care of your heart first, Michie."
    },
    {
      title: "Lighter Forward",
      isSpecial: false,
      content:
        "Whatever felt heavy, disappointing, or unfinished in the past months, I hope you leave it behind as this year closes. Not every chapter has to last forever to have mattered—what counts now is that you move forward lighter."
    },
    {
      title: "Steady Resilience",
      isSpecial: false,
      content:
        "Even when days feel uncertain, remember how far you've already come on your own. You're more resilient than you give yourself credit for, Michie, and I genuinely believe good things are lining up for you."
    },
    {
      title: "A Gentle New Year",
      isSpecial: false,
      content:
        "As a new year approaches, my wish for you is simple: steady health, people who treat you with genuine care, and small everyday wins that remind you how good life can still be."
    },
    {
      title: "Special Message",
      isSpecial: true,
      content:
        "Michie, I may not always be around to see where life takes you, but I'll always hope it takes you somewhere beautiful. I hope you achieve everything you've been hoping for, find plenty of reasons to be happy, and keep being the kind, thoughtful person you already are."
    }
  ],

  // The 7th Christmas letter is locked behind a two-digit code.
  specialMessageCode: "26",
  specialClue: "angka pertama kali kita komunikasi - discord",
  specialExtraClue: "+1 christmas",
  specialUnlockedMessage:
    "yey selamat ya kamu jadinya tau deh ini spesial messagenya",

  birthdayLetters: [
    {
      title: "Wishes & Prayers",
      content:
        "Happy Birthday, Michie! Today is all about celebrating you and the life ahead of you. My prayer for this new age is that you're surrounded by genuine happiness, good health, peace of mind, and doors opening to everything you've been quietly praying for. May this year be the gentlest and brightest one yet."
    },
    {
      title: "Growing & Healing",
      content:
        "Growing older isn't about having every answer—it's about choosing peace over chaos and learning to be gentle with yourself. Whatever past hurt or hesitation ever made you doubt your worth, I hope you outgrow it completely. You deserve to walk into new chapters without carrying old weight."
    },
    {
      title: "Knowing Your Worth",
      content:
        "Never shrink yourself or settle for less just to keep the peace, Michie. As you step into a new year of your life, I hope you always recognize your own value and keep only spaces and people around you that feel safe, honest, and mutual."
    },
    {
      title: "Quiet Strength",
      content:
        "Even on the days when nobody sees how hard you're trying, please know that your effort counts. You've survived every tough day so far, and that quiet strength you have will always carry you through whatever comes next."
    },
    {
      title: "Sincere Final Thought",
      content:
        "Life moves in seasons, and no matter how paths change, wanting the absolute best for you will never change. Keep chasing what makes your soul feel alive, keep protecting your peace, and never forget that you are worthy of a life that feels truly good."
    }
  ],

  bellSlideLabel: "Ada pesen nih dari dia (Ian)",
  bellSlideMessage:
    "Michie, before we wrap everything up, there's one more thing I really wanted to leave here for you. Looking at who you are right now, I just feel genuinely proud of you—not in a loud or complicated way, just a quiet, sincere pride in watching you grow into the person you've become. Life hasn't always been easy, and you've had plenty of moments where you had to figure things out on your own, yet you're still standing, still learning, and still carrying yourself with your own kind of grace. More than anything, I'm grateful that we can still check in and keep things warm between us. Wherever life takes you next, I hope you always feel proud of how far you've come, and I hope you never doubt that you're doing better than you think.",

  christmasClosingNote:
    "Wishing you a calm, warm holiday season and nothing but good things ahead, Michie.",
  birthdayClosingNote:
    "Here's to a year full of peace, good health, and genuine happiness for you, Michie.",

  /* ------------------------------------------------------------------ *
   *  Music
   *  YouTube links play through the YouTube IFrame API.
   *  Direct audio files (mp3/ogg/wav/m4a) are also supported.
   * ------------------------------------------------------------------ */
  christmasAudioUrl: "https://youtu.be/KhqNTjbQ71A?si=4OOfJM4sOjRPgOkM",
  christmasAudioTitle: "Last Christmas — Wham!",
  birthdayAudioUrl: "https://youtu.be/SfrIHYu8u9c?si=_yRhTEWLRZeWqo-S",
  birthdayAudioTitle: "Stars — Arash Buana",
  // Ian view song — this URL powers both the embedded player and the YouTube link.
  ianMessageAudioUrl: "https://youtu.be/g5qU7p7yOY8?si=XlUNXFPpgfxbHzbN",
  ianMessageAudioTitle: "Love Me Harder — Ariana Grande, The Weeknd",

  /* ------------------------------------------------------------------ *
   *  Ian's Message + Closing page
   * ------------------------------------------------------------------ */
  birthdayIanMessage:
    "Hey Michie, before anything else, I just want to remind you how genuinely proud I am of how far you’ve come and how hard you keep trying—even on the quiet days when nobody else sees the effort you put in. You deserve good things, peaceful mornings, and people around you who truly appreciate your kindness.\n\nThere’s also a quiet meaning behind the songs I picked for this gift. With Arash Buana’s Stars, the line ‘I’ll leave soon, far from you’ feels uncomfortably close to something that could actually become my reality—even though the next lyric, ‘please hold me till I disappear,’ is something that obviously isn't possible anymore. And then there’s Love Me Harder, which carries a completely different kind of memory: it’s tied to a specific video from when we made content for the very first time, the kind of sound that immediately brings that moment back.\n\nNo matter where life takes us from here, please keep taking care of yourself, don’t be too hard on yourself when things get heavy, and keep chasing whatever makes you feel alive and happy. I’m always rooting for your best days ahead.",

  closingIanMessage:
    "Michie, thank you for taking the time to open all of this. I know gifts and words can't fix everything, but I hope this little corner of the internet made your day a bit lighter. Whatever you're carrying right now, you don't have to carry it perfectly—just keep going at your own pace. You've already come further than you sometimes give yourself credit for.",

  finalClosingWords:
    "If there's one thing I hope you take from all of this, it's that you're allowed to rest, you're allowed to grow, and you're allowed to want good things for yourself. Take care of your heart, Michie. I'm rooting for you—always."
};
