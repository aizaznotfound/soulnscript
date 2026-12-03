/* =========================================================
   SOUL & SCRIPT — bilingual team renderer
   ========================================================= */

const TEAM_LABELS = {
  founders: "team.founders", editorial: "team.editorial", media: "team.media", promotion: "team.promotion",
  judges: "team.judges", communication: "team.communication", finance: "team.finance"
};
const TEAM_GROUP_NAMES = {
  founders: "Founders & Co-Founders", editorial: "Editorial Board", media: "Media Team",
  promotion: "Promotional Team", judges: "Judges", communication: "Communication Team", finance: "Finance Team"
};
const TEAM_ORDER = ["founders", "editorial", "media", "promotion", "judges", "communication", "finance"];
const TEAM_LEADERSHIP_GROUPS = new Set(["founders", "editorial"]);
const TEAM_CARD_STYLES = ["classic", "portrait", "editorial", "spotlight", "minimal"];

function teamGroupInfo(raw){
  const value = String(raw || "founders").normalize("NFKC").replace(/[\u0000-\u001f\u007f]/g, "").trim().replace(/\s+/g, " ") || "founders";
  const normalized = value.toLowerCase();
  const known = TEAM_ORDER.find(key => key === normalized || TEAM_GROUP_NAMES[key].toLowerCase() === normalized);
  return known
    ? { key: known, value, custom: false }
    : { key: `custom:${normalized}`, value, custom: true };
}

function teamGroupLabel(info){
  return info.custom ? info.value : ssUi(TEAM_LABELS[info.key]);
}

function teamGroupId(info){
  if(!info.custom) return `team-${info.key}`;
  const slug = info.value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);
  let hash = 2166136261;
  for(const char of info.key) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
  return `team-${slug || "custom"}-${(hash >>> 0).toString(36)}`;
}

function teamMemberCardHTML(member, index = 0, leadershipGroup = false){
  const name = escapeHtml(ssField(member, "name"));
  const role = escapeHtml(ssField(member, "role"));
  const bio = escapeHtml(ssField(member, "bio"));
  const initials = escapeHtml((ssField(member, "name") || "?").trim().split(/\s+/).map(w => w[0]).slice(0,2).join("").toUpperCase());
  const fallbackStyle = leadershipGroup ? "editorial" : "classic";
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

  const groups = new Map();
  const infoByKey = new Map();
  members.forEach(member => {
    const info = teamGroupInfo(member.team);
    infoByKey.set(info.key, info);
    if(!groups.has(info.key)) groups.set(info.key, []);
    groups.get(info.key).push(member);
  });

  const orderOf = (member) => {
    const value = Number(member.order);
    return member.order !== "" && Number.isFinite(value) ? value : 99;
  };
  groups.forEach(group => group.sort((a,b) => orderOf(a) - orderOf(b)));

  const knownKeys = TEAM_ORDER.filter(key => groups.has(key));
  const customKeys = [...infoByKey.values()]
    .filter(info => info.custom)
    .sort((a,b) => a.value.localeCompare(b.value, undefined, { sensitivity: "base" }))
    .map(info => info.key);
  const keys = [...knownKeys, ...customKeys];
  const index = `<nav class="team-index" aria-label="Team sections"><span class="team-index-label">Explore the teams</span>${keys.map(key => {
    const info = infoByKey.get(key);
    return `<a href="#${teamGroupId(info)}">${escapeHtml(teamGroupLabel(info))}<span>${groups.get(key).length}</span></a>`;
  }).join("")}</nav>`;
  const sections = keys.map(key => {
    const info = infoByKey.get(key);
    const label = escapeHtml(teamGroupLabel(info));
    const group = groups.get(key);
    const leadershipGroup = !info.custom && TEAM_LEADERSHIP_GROUPS.has(info.key);
    return `<section class="team-group" id="${teamGroupId(info)}"><h3><span>${label}</span><span class="team-group-count">${group.length} ${escapeHtml(ssUi(group.length === 1 ? "ui.member" : "ui.members"))}</span></h3><div class="team-grid">${group.map((member, i) => teamMemberCardHTML(member, i, leadershipGroup)).join("")}</div></section>`;
  }).join("");
  mount.innerHTML = `${index}${sections}`;
}

