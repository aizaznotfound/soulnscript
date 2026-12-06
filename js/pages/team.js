/* =========================================================
   SOUL & SCRIPT — TEAM PAGE INITIALIZER
   ========================================================= */

(() => {

"use strict";

function initTeamPage() {

  const mount = document.getElementById("team-groups");

  if (!mount) return;

  if (typeof window.renderTeamPage === "function") {

    window.renderTeamPage();

  } else {

    console.error(
      "Soul & Script: Team renderer failed to load."
    );

    mount.innerHTML = `
      <div class="empty-state">
        The team directory could not be loaded.
        Please refresh the page and try again.
      </div>
    `;

  }

}


// Support both bottom-of-body and deferred/head execution.
if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    initTeamPage,
    { once: true }
  );

} else {

  initTeamPage();

}

})();
