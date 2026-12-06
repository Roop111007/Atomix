/* ATOMIX online API configuration.
   Web/PWA hosted on the same domain: leave the value empty.
   Android WebView or Electron: after deploying, set the HTTPS URL, e.g.
   window.ATOMIX_API_BASE = "https://your-project.vercel.app";
   Never put API keys in this file. The Gemini key belongs in Vercel Environment Variables. */
window.ATOMIX_API_BASE = window.ATOMIX_API_BASE || "https://atomix-kappa.vercel.app";
