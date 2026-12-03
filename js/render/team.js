/* =========================================================
   SOUL & SCRIPT — bilingual team renderer
   ========================================================= */

const TEAM_LABELS = {
  founders: "team.founders", editorial: "team.editorial", media: "team.media", promotion: "team.promotion",
  judges: "team.judges", communication: "team.communication", finance: "team.finance"
};
const TEAM_ORDER = ["founders", "editorial", "media", "promotion", "judges", "communication", "finance"];

const TEAM_CARD_STYLES = ["classic", "portrait", "editorial", "spotlight", "minimal"];

function teamMemberCardHTML(member, index = 0, groupIndex = 2){
  const name = escapeHtml(ssField(member, "name"));
  const role = escapeHtml(ssField(member, "role"));
  const bio = escapeHtml(ssField(member, "bio"));
  const initials = escapeHtml((ssField(member, "name") || "?").trim().split(/\s+/).map(w => w[0]).slice(0,2).join("").toUpperCase());
  const fallbackStyle = groupIndex < 2 ? "editorial" : "classic";
  const requestedStyle = member.cardStyle || fallbackStyle;
  const cardStyle = TEAM_CARD_STYLES.includes(requestedStyle) ? requestedStyle : fallbackStyle;
  const photo = member.photo ? `<img src="${escapeHtml(member.photo)}" alt="${name}" loading="lazy">` : `<span class="team-avatar-initials">${initials}</span>`;
  const delay = Math.min(index, 8) * 45;
  return `<article class="team-card team-card--${cardStyle}" style="transition-delay:${delay}ms;"><div class="team-avatar">${photo}</div><div class="team-card-copy"><h4>${name}</h4>${role ? `<div class="team-role">${role}</div>` : ""}${bio ? `<p class="team-bio">${bio}</p>` : ""}</div></article>`;
}

function renderTeamPage(){
  const mount = document.getElementById("team-groups");
  if(!mount) return;
  const members = Array.isArray(window.TEAM) ? window.TEAM : [];
  if(!members.length){ mount.innerHTML = `<div class="empty-state">${escapeHtml(ssUi("ui.noTeam"))}</div>`; return; }
  const groups = {};
  members.forEach(member => {
    const key = member.team && TEAM_LABELS[member.team] ? member.team : "founders";
    (groups[key] = groups[key] || []).push(member);
  });
  Object.keys(groups).forEach(key => groups[key].sort((a,b) => (Number(a.order) || 99) - (Number(b.order) || 99)));
  const keys = TEAM_ORDER.filter(key => groups[key] && groups[key].length);
  const index = `<nav class="team-index" aria-label="Team sections"><span class="team-index-label">Explore the teams</span>${keys.map(key => `<a href="#team-${key}">${escapeHtml(ssUi(TEAM_LABELS[key]))}<span>${groups[key].length}</span></a>`).join("")}</nav>`;
  mount.innerHTML = `${index}${keys.map((key, groupIndex) => `<section class="team-group" id="team-${key}"><h3><span>${escapeHtml(ssUi(TEAM_LABELS[key]))}</span><span class="team-group-count">${groups[key].length} ${escapeHtml(ssUi(groups[key].length === 1 ? "ui.member" : "ui.members"))}</span></h3><div class="team-grid">${groups[key].map((member, i) => teamMemberCardHTML(member, i, groupIndex)).join("")}</div></section>`).join("")}`;
}
