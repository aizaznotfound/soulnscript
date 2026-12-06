/* =========================================================
   SOUL & SCRIPT — BILINGUAL TEAM RENDERER
   Improved version
   ========================================================= */

(() => {
"use strict";

const TEAM_LABELS = {
  founders: "team.founders",
  editorial: "team.editorial",
  media: "team.media",
  promotion: "team.promotion",
  judges: "team.judges",
  communication: "team.communication",
  finance: "team.finance"
};

const TEAM_GROUP_NAMES = {
  founders: "Founders & Co-Founders",
  editorial: "Editorial Board",
  media: "Media Team",
  promotion: "Promotional Team",
  judges: "Judges",
  communication: "Communication Team",
  finance: "Finance Team"
};

const TEAM_ORDER = [
  "founders",
  "editorial",
  "media",
  "promotion",
  "judges",
  "communication",
  "finance"
];

const TEAM_LEADERSHIP_GROUPS = new Set([
  "founders",
  "editorial"
]);

const TEAM_CARD_STYLES = [
  "classic",
  "portrait",
  "editorial",
  "spotlight",
  "minimal"
];


/* =========================================================
   GENERAL HELPERS
   ========================================================= */

function teamField(member, field) {
  const value = ssField(member, field);
  return value == null ? "" : String(value);
}

function teamGroupInfo(raw) {

  const value = String(raw || "founders")
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .replace(/\s+/g, " ") || "founders";

  const normalized = value.toLowerCase();

  const known = TEAM_ORDER.find(key =>
    key === normalized ||
    TEAM_GROUP_NAMES[key].toLowerCase() === normalized
  );

  return known
    ? {
        key: known,
        value,
        custom: false
      }
    : {
        key: `custom:${normalized}`,
        value,
        custom: true
      };
}


function teamGroupLabel(info) {

  return info.custom
    ? info.value
    : ssUi(TEAM_LABELS[info.key]);

}


/* =========================================================
   UNIQUE SECTION IDS
   ========================================================= */

function teamGroupId(info) {

  if (!info.custom) {
    return `team-${info.key}`;
  }

  const slug = info.value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);

  let hash = 2166136261;

  for (const char of info.key) {
    hash = Math.imul(
      hash ^ char.codePointAt(0),
      16777619
    );
  }

  return `team-${slug || "custom"}-${(hash >>> 0).toString(36)}`;

}


/* =========================================================
   IMAGE URL VALIDATION
   ========================================================= */

function safeTeamPhoto(raw) {

  const value = String(raw || "").trim();

  if (!value) return "";

  // Reject control characters.
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    return "";
  }

  try {

    const resolved = new URL(value, document.baseURI);

    // Only HTTP and HTTPS image URLs are accepted.
    if (
      resolved.protocol !== "https:" &&
      resolved.protocol !== "http:"
    ) {
      return "";
    }

    return value;

  } catch {

    return "";

  }

}


/* =========================================================
   DISPLAY ORDER
   ========================================================= */

function teamMemberOrder(member) {

  const raw = member.order;

  if (raw === undefined || raw === null) {
    return 99;
  }

  if (typeof raw === "string" && !raw.trim()) {
    return 99;
  }

  if (typeof raw !== "number" && typeof raw !== "string") {
    return 99;
  }

  const value = Number(raw);

  return Number.isFinite(value) ? value : 99;

}


/* =========================================================
   MEMBER CARD
   ========================================================= */

function teamMemberCardHTML(member, index = 0, leadershipGroup = false) {

  const rawName = teamField(member, "name");
  const rawRole = teamField(member, "role");
  const rawBio = teamField(member, "bio");

  const name = escapeHtml(rawName);
  const role = escapeHtml(rawRole);
  const bio = escapeHtml(rawBio);

  const initials = escapeHtml(
    rawName.trim()
      ? rawName.trim()
          .split(/\s+/)
          .map(word => Array.from(word)[0] || "")
          .slice(0, 2)
          .join("")
          .toUpperCase()
      : "?"
  );

  // Card style validation.
  const fallbackStyle = leadershipGroup
    ? "editorial"
    : "classic";

  const requestedStyle = String(
    member.cardStyle || fallbackStyle
  ).toLowerCase();

  const cardStyle = TEAM_CARD_STYLES.includes(requestedStyle)
    ? requestedStyle
    : fallbackStyle;

  // Validate profile image.
  const photo = safeTeamPhoto(member.photo);

  const avatar = photo

    ? `<img
        src="${escapeHtml(photo)}"
        alt="${name || "Team member"}"
        loading="lazy"
        decoding="async"
      >`

    : `<span class="team-avatar-initials">${initials}</span>`;

  // Staggered card animation.
  const delay = Math.min(index, 8) * 45;

  return `
    <article
      class="team-card team-card--${cardStyle}"
      style="transition-delay:${delay}ms;"
    >

      <div class="team-avatar">
        ${avatar}
      </div>

      <div class="team-card-copy">

        <h4>${name}</h4>

        ${role
          ? `<div class="team-role">${role}</div>`
          : ""
        }

        ${bio
          ? `<p class="team-bio">${bio}</p>`
          : ""
        }

      </div>

    </article>
  `;

}


/* =========================================================
   MAIN TEAM PAGE RENDERER
   ========================================================= */

function renderTeamPage() {

  const mount = document.getElementById("team-groups");

  if (!mount) return;

  // Read and validate team data.
  const members = Array.isArray(window.TEAM)

    ? window.TEAM.filter(member =>
        member &&
        typeof member === "object" &&
        !Array.isArray(member)
      )

    : [];


  // Empty state.
  if (!members.length) {

    mount.innerHTML = `
      <div class="empty-state">
        ${escapeHtml(ssUi("ui.noTeam"))}
      </div>
    `;

    return;

  }


  /* -------------------------------------------------------
     GROUP MEMBERS
     ------------------------------------------------------- */

  const groups = new Map();
  const infoByKey = new Map();

  members.forEach(member => {

    const info = teamGroupInfo(member.team);

    if (!groups.has(info.key)) {

      groups.set(info.key, []);

      // Preserve the first group's original display name.
      infoByKey.set(info.key, info);

    }

    groups.get(info.key).push(member);

  });


  /* -------------------------------------------------------
     SORT MEMBERS
     ------------------------------------------------------- */

  const byName = (a, b) => {

    return teamField(a, "name").localeCompare(
      teamField(b, "name"),
      undefined,
      { sensitivity: "base" }
    );

  };

  groups.forEach(group => {

    group.sort((a, b) =>

      teamMemberOrder(a) - teamMemberOrder(b) ||
      byName(a, b)

    );

  });


  /* -------------------------------------------------------
     SORT GROUPS
     ------------------------------------------------------- */

  const groupRank = key => {

    return groups.get(key).reduce(
      (minimum, member) =>
        Math.min(minimum, teamMemberOrder(member)),
      99
    );

  };

  const knownIndex = key => {

    const index = TEAM_ORDER.indexOf(key);

    return index === -1
      ? TEAM_ORDER.length
      : index;

  };

  const keys = [...groups.keys()].sort((a, b) => {

    const infoA = infoByKey.get(a);
    const infoB = infoByKey.get(b);

    return (
      groupRank(a) - groupRank(b) ||

      knownIndex(a) - knownIndex(b) ||

      infoA.value.localeCompare(
        infoB.value,
        undefined,
        { sensitivity: "base" }
      )
    );

  });


  /* -------------------------------------------------------
     TEAM NAVIGATION INDEX
     ------------------------------------------------------- */

  const indexHTML = `
    <nav class="team-index" aria-label="Team sections">

      <span class="team-index-label">
        Explore the teams
      </span>

      ${keys.map(key => {

        const info = infoByKey.get(key);
        const label = escapeHtml(teamGroupLabel(info));

        return `
          <a href="#${teamGroupId(info)}">

            ${label}

            <span>${groups.get(key).length}</span>

          </a>
        `;

      }).join("")}

    </nav>
  `;


  /* -------------------------------------------------------
     TEAM SECTIONS
     ------------------------------------------------------- */

  const sectionsHTML = keys.map(key => {

    const info = infoByKey.get(key);

    const label = escapeHtml(teamGroupLabel(info));

    const group = groups.get(key);

    const leadershipGroup =
      !info.custom &&
      TEAM_LEADERSHIP_GROUPS.has(info.key);

    const memberCards = group.map((member, index) =>

      teamMemberCardHTML(
        member,
        index,
        leadershipGroup
      )

    ).join("");


    const memberCount = group.length;

    const countLabel = escapeHtml(
      ssUi(memberCount === 1 ? "ui.member" : "ui.members")
    );


    return `

      <section
        class="team-group"
        id="${teamGroupId(info)}"
      >

        <h3>

          <span>${label}</span>

          <span class="team-group-count">
            ${memberCount} ${countLabel}
          </span>

        </h3>

        <div class="team-grid">

          ${memberCards}

        </div>

      </section>

    `;

  }).join("");


  /* -------------------------------------------------------
     FINAL OUTPUT
     ------------------------------------------------------- */

  mount.innerHTML = indexHTML + sectionsHTML;

}


/* =========================================================
   EXPOSE PUBLIC RENDERER
   ========================================================= */

window.renderTeamPage = renderTeamPage;

})();
