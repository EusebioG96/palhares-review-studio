/* Palhares Review Studio · settings
   Change these values without touching the rest of the code.
   Media files go in the assets/ folder with the exact names below (see assets/LEEME.txt). */
window.PRS_CONFIG = {
  academy: 'Palhares Academy',
  coach: 'P. C. Palhares',
  metafy: 'https://metafy.gg/@pcpalhares',
  metafyLabel: 'metafy.gg/@pcpalhares',

  // Language of the tool's screens: 'pt' (Brazilian Portuguese) or 'en'.
  // Each user can switch it with the button at the top right; the choice is remembered.
  uiLanguage: 'pt',

  // Language of a new review's PDF: 'en', 'pt' (Brazilian Portuguese) or 'es'
  defaultLanguage: 'en',

  // Last page: "Book a session" box with the Metafy link and an optional discount code
  ctaByDefault: true,
  defaultCode: '',

  // Days the coach has to deliver after the order arrives (shown in the order list)
  deliveryDays: 3,

  media: {
    academyLogo: 'assets/logo-academy.png',          // light emblem, for the dark screens
    academyLogoPdf: 'assets/logo-academy-dark.png',  // dark emblem, for the light PDF pages
    manalabLogo: 'assets/logo-manalab.png',
    signature: 'assets/signature.png'
  }
};
