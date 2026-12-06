/* =========================================================
   SOUL & SCRIPT — js/bootstrap.js
   Footer year + shared nav behaviour. Loaded last of the
   shared scripts, right before any page-specific script.
   ========================================================= */
document.addEventListener("DOMContentLoaded", () => {
  const yearEl = document.getElementById("footer-year");
  if(yearEl) yearEl.textContent = new Date().getFullYear();
  markActiveNav();
  initMobileNav();
  initMenus();
});

/* Broken-image fallback: if an article/card image can't load (dead link, or a
   page URL such as an Instagram post pasted instead of a direct image), hide
   it instead of showing a broken-image icon. "error" doesn't bubble, so listen
   in the capture phase. */
document.addEventListener("error", (e) => {
  const img = e.target;
  if(!img || img.tagName !== "IMG" || img.closest(".team-avatar")) return;
  const holder = img.closest("figure, .hero-media, .thumb") || img;
  holder.style.display = "none";
}, true);
