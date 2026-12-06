'use strict';

/* =========================================================
   SOUL & SCRIPT — js/pages/editor.js
   Staff publishing tool — content form, live preview, GitHub upload/manage, contributor submissions review.
   Page-specific script for editor.html. Loaded last, after all
   shared js/lib, js/render, js/nav.js, js/richtext.js, js/bootstrap.js.
   ========================================================= */

let downloadLog = [];
// Older versions stored the admin password in this browser. Erase it on sight.
try{ localStorage.removeItem("gkmc_editor_auth_v1"); }catch(e){}

// Keep browser validation aligned with functions/_lib/validate.js.
// The server sniffs the actual bytes and currently accepts only JPG, PNG, GIF and WebP.
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const IMAGE_EXTENSIONS = /\.(?:jpe?g|png|webp|gif)$/i;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const previewObjectUrls = new Map();

function localDateISO(date = new Date()){
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidISODate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const parsed = new Date(`${value}T00:00:00`);
  return !Number.isNaN(parsed.getTime()) && localDateISO(parsed) === value;
}

function safeWebUrl(value, allowBlob = false){
  const raw = String(value || "").trim();
  if(!raw) return "";

  // These repository-relative paths must remain relative. In particular,
  // video-upload.js and delete.js expect the exact /media/videos/<filename>
  // form, and delete.js uses images/<filename> to clean up owned images.
  if(/^images\/[A-Za-z0-9._-]+$/.test(raw)) return raw;
  if(/^\/media\/videos\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:mp4|webm)$/i.test(raw)) return raw;

  try{
    const url = new URL(raw);
    if((url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password) return url.href;
    if(allowBlob && url.protocol === "blob:" && url.origin === window.location.origin) return url.href;
  }catch(e){}
  return "";
}

function safeLinkUrl(value){
  const raw = String(value || "").trim();
  if(!raw) return "";
  try{
    const url = new URL(raw);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  }catch(e){ return ""; }
}

function validateImageFile(file){
  if(!file) return "";
  if(file.size > MAX_IMAGE_BYTES) return "Images must be 6 MB or smaller.";
  const mime = String(file.type || "").toLowerCase();
  const extensionAllowed = IMAGE_EXTENSIONS.test(file.name || "");
  if(!extensionAllowed) return "Choose a JPG, PNG, WebP or GIF image.";
  // Some browsers report application/octet-stream for otherwise valid images.
  // Let the server's byte-level sniffing decide those; reject explicit MIME mismatches.
  if(mime && mime !== "application/octet-stream" && !IMAGE_TYPES.has(mime)){
    return "Choose a JPG, PNG, WebP or GIF image.";
  }
  return "";
}

const IMAGE_PREVIEW_FIELDS = {
  post: { input: "p-image-file", wrap: "p-image-preview", image: "p-image-preview-img" },
  team: { input: "tm-image-file", wrap: "tm-image-preview", image: "tm-image-preview-img" },
  photo: { input: "ph-image-file", wrap: "ph-image-preview", image: "ph-image-preview-img" },
  event: { input: "ev-image-file", wrap: "ev-image-preview", image: "ev-image-preview-img" }
};

function clearImagePreview(type){
  const fields = IMAGE_PREVIEW_FIELDS[type];
  if(!fields) return;
  const oldUrl = previewObjectUrls.get(type);
  if(oldUrl){ URL.revokeObjectURL(oldUrl); previewObjectUrls.delete(type); }
  const img = document.getElementById(fields.image);
  const wrap = document.getElementById(fields.wrap);
  if(img) img.removeAttribute("src");
  if(wrap) wrap.style.display = "none";
}

function updateImagePreview(type, file){
  const fields = IMAGE_PREVIEW_FIELDS[type];
  if(!fields) return;
  clearImagePreview(type);
  const wrap = document.getElementById(fields.wrap);
  const img = document.getElementById(fields.image);
  if(!file || !wrap || !img) return;
  const problem = validateImageFile(file);
  if(problem){
    const input = document.getElementById(fields.input);
    if(input) input.value = "";
    showStatus(type === "post" ? "p-status" : type === "team" ? "tm-status" : type === "photo" ? "ph-status" : "ev-status-msg", "error", problem);
    return;
  }
  const url = URL.createObjectURL(file);
  previewObjectUrls.set(type, url);
  img.src = url;
  wrap.style.display = "block";
}

function safeEditorHTML(value){
  const template = document.createElement("template");
  template.innerHTML = String(value || "");
  const allowed = new Set([
    "P", "H1", "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "FIGURE", "FIGCAPTION",
    "DIV", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD", "B", "STRONG", "I", "EM", "A", "BR", "IMG"
  ]);
  function clean(node){
    if(node.nodeType === Node.TEXT_NODE) return escapeHtml(node.nodeValue || "");
    if(node.nodeType !== Node.ELEMENT_NODE) return "";
    const tag = node.tagName.toUpperCase();
    if(tag === "BR") return "<br>";
    if(tag === "IMG"){
      const src = safeWebUrl(node.getAttribute("src"));
      if(!src) return "";
      const alt = escapeHtml(node.getAttribute("alt") || "");
      return `<img src="${escapeHtml(src)}" alt="${alt}" loading="lazy">`;
    }
    const children = Array.from(node.childNodes).map(clean).join("");
    if(!allowed.has(tag)) return children;
    if(tag === "A"){
      const href = safeLinkUrl(node.getAttribute("href"));
      return href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${children}</a>` : children;
    }
    if(tag === "H1" || tag === "H2" || tag === "H3") return `<h3>${children}</h3>`;
    return `<${tag.toLowerCase()}>${children}</${tag.toLowerCase()}>`;
  }
  return Array.from(template.content.childNodes).map(clean).join("");
}
function labelFromMap(mapName, key, fallback = ""){
  const map = mapName === "TEAM_LABELS"
    ? (typeof TEAM_LABELS !== "undefined" ? TEAM_LABELS : null)
    : (typeof CATEGORY_LABELS !== "undefined" ? CATEGORY_LABELS : null);
  return map && key && Object.prototype.hasOwnProperty.call(map, key) && map[key]
    ? String(map[key])
    : String(fallback || "");
}

window.addEventListener("beforeunload", () => {
  previewObjectUrls.forEach(url => URL.revokeObjectURL(url));
  previewObjectUrls.clear();
  if(videoPreviewObjectUrl) URL.revokeObjectURL(videoPreviewObjectUrl);
});


/* =========================================================================
   Bilingual fields · safer publishing · drafts · approval options
   ========================================================================= */

// ---- Urdu companion fields (the site reads <field>_ur when a reader picks اردو) ----
const UR_FIELDS = {
  post:  [["p-title-ur","title_ur"],["p-deck-ur","deck_ur"],["p-author-ur","author_ur"],["p-readtime-ur","readTime_ur"],["p-caption-ur","imageCaption_ur"]],
  video: [["v-title-ur","title_ur"],["v-deck-ur","deck_ur"],["v-author-ur","author_ur"]],
  photo: [["ph-title-ur","title_ur"],["ph-caption-ur","caption_ur"],["ph-author-ur","author_ur"]],
  event: [["ev-title-ur","title_ur"],["ev-description-ur","description_ur"],["ev-location-ur","location_ur"]],
  team:  [["tm-name-ur","name_ur"],["tm-role-ur","role_ur"],["tm-bio-ur","bio_ur"]]
};
const UR_BLOCKS = { post: "p-ur-block", video: "v-ur-block", photo: "ph-ur-block", event: "ev-ur-block", team: "tm-ur-block" };
function readUrdu(type){
  const out = {};
  (UR_FIELDS[type] || []).forEach(([id, key]) => {
    const field = document.getElementById(id);
    const value = field ? String(field.value || "").trim() : "";
    if(value) out[key] = value;
  });
  return out;
}
function fillUrdu(type, item){
  let any = false;
  (UR_FIELDS[type] || []).forEach(([id, key]) => {
    const field = document.getElementById(id);
    if(!field) return;
    const value = typeof (item && item[key]) === "string" ? item[key] : "";
    field.value = value;
    if(value.trim()) any = true;
  });
  if(type === "post" && item && Array.isArray(item.body_ur) && item.body_ur.length) any = true;
  const block = document.getElementById(UR_BLOCKS[type]);
  if(block) block.open = any;
}

// ---- Fields the form models, per type. Anything else in a saved file is carried over on re-publish ----
const MODELED = {
  post:  ["slug","category","featured","title","deck","author","date","readTime","image","imageCaption","tags","body","body_ur"],
  video: ["slug","title","deck","author","date","youtubeId","videoUrl","thumbnail","tags"],
  photo: ["slug","title","caption","author","date","tags","image"],
  event: ["slug","title","description","date","time","location","link","endDate","status","image"],
  team:  ["slug","name","role","team","order","bio","photo","cardStyle"]
};
const editingOriginal = { post: null, video: null, photo: null, event: null, team: null };
const editingActive = { post: false, video: false, photo: false, event: false, team: false };
function withExtras(type, data){
  const orig = editingOriginal[type];
  if(!orig || !editingActive[type]) return data;
  const merged = { ...orig };
  MODELED[type].forEach(k => delete merged[k]);               // the form owns these (so clearing a field really clears it)
  UR_FIELDS[type].forEach(([, k]) => delete merged[k]);
  return Object.assign(merged, data);
}
function afterEdit(type, item){
  editingOriginal[type] = item;
  editingActive[type] = true;
  fillUrdu(type, item);
  if(type === "post"){
    document.getElementById("p-body-ur-editor").innerHTML = bodyArrayToEditorHTML(item.body_ur);
    updateUrCounts();
  }
  if(type === "video"){
    document.getElementById("v-tags").value = (item.tags || []).join(", ");
    const isAuto = !item.thumbnail || /img\.youtube\.com\/vi\/[^/]+\/(maxres|hq)default\.jpg$/.test(item.thumbnail);
    document.getElementById("v-thumb").value = isAuto ? "" : item.thumbnail;
    document.getElementById("v-source").value = item.videoUrl ? "upload" : "youtube";
    clearVideoFilePreview();
    document.getElementById("v-video-file").value = "";
    showCurrentVideo(item.videoUrl || "");
    setVideoSource(document.getElementById("v-source").value);
  }
}

// ---- YouTube helpers ----
function parseYouTubeId(input){
  const value = String(input || "").trim();
  if(!value) return "";
  if(/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
  try{
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let candidate = "";
    if(host === "youtu.be"){
      candidate = url.pathname.split("/").filter(Boolean)[0] || "";
    } else if(["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"].includes(host)){
      candidate = url.searchParams.get("v") || "";
      if(!candidate){
        const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
        candidate = match ? match[1] : "";
      }
    }
    return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : "";
  }catch(e){ return ""; }
}
function imageLoads(url, ms){
  return new Promise(resolve => {
    const img = new Image();
    let settled = false;
    const finish = (ok) => {
      if(settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), ms || 4000);
    img.onload = () => finish(img.naturalWidth > 200);
    img.onerror = () => finish(false);
    img.src = url;
  });
}
async function pickYouTubeThumb(id){
  const hd = `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  return (await imageLoads(hd)) ? hd : `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}
let videoPreviewObjectUrl = "";
function showCurrentVideo(url){
  const mount = document.getElementById("v-current-video");
  mount.replaceChildren();
  const safeUrl = safeWebUrl(url);
  if(!safeUrl){ mount.hidden = true; return; }
  mount.hidden = false;
  mount.appendChild(document.createTextNode("Current uploaded film is attached."));
  const link = document.createElement("a");
  link.href = safeUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open it";
  mount.appendChild(link);
}
function setVideoSource(source){
  const upload = source === "upload";
  document.getElementById("v-youtube-wrap").hidden = upload;
  document.getElementById("v-upload-wrap").hidden = !upload;
  document.getElementById("v-youtube").required = !upload;
  document.getElementById("v-video-file").required = upload && !(editingOriginal.video && safeWebUrl(editingOriginal.video.videoUrl));
  renderVideoPreview();
}
function clearVideoFilePreview(){
  if(videoPreviewObjectUrl){ URL.revokeObjectURL(videoPreviewObjectUrl); videoPreviewObjectUrl = ""; }
  const mount = document.getElementById("v-video-preview");
  mount.replaceChildren();
  mount.hidden = true;
}
document.getElementById("v-source").addEventListener("change", (e) => setVideoSource(e.target.value));
document.getElementById("v-video-file").addEventListener("change", (e) => {
  clearVideoFilePreview();
  const file = e.target.files[0];
  if(!file) return;
  if(!/\.(mp4|webm)$/i.test(file.name)){
    showStatus("v-status", "error", "Choose an MP4 or WebM video file.");
    e.target.value = "";
    return;
  }
  if(file.size > 80 * 1024 * 1024){
    showStatus("v-status", "error", "Videos must be 80 MB or smaller. Compress the film and try again.");
    e.target.value = "";
    return;
  }
  videoPreviewObjectUrl = URL.createObjectURL(file);
  const mount = document.getElementById("v-video-preview");
  const player = document.createElement("video");
  player.controls = true;
  player.preload = "metadata";
  player.playsInline = true;
  player.src = videoPreviewObjectUrl;
  mount.replaceChildren(player);
  mount.hidden = false;
  hideStatus("v-status");
});
document.getElementById("v-youtube").addEventListener("change", (e) => {
  const id = parseYouTubeId(e.target.value);
  if(id) e.target.value = id;
  renderVideoPreview();
});
["v-tags","v-thumb","v-youtube"].forEach(id => document.getElementById(id).addEventListener("input", renderVideoPreview));

// ---- Validation before anything is published ----
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const val = (id) => { const field = document.getElementById(id); return field ? String(field.value || "").trim() : ""; };
function slugProblem(slug, titleFieldName){
  if(!slug) return `The ${titleFieldName} has no English letters — type an English URL slug (letters, numbers, hyphens) in the slug box.`;
  if(!SLUG_RE.test(slug)) return "The URL slug can only contain lowercase letters, numbers and single hyphens (e.g. my-article-title).";
  return "";
}
const PUBLISH_CFG = {
  post: { status: "p-status", read: () => readPostForm(), check(){
    if(!val("p-title")) return "Add a headline first.";
    const sp = slugProblem(val("p-slug") || slugify(val("p-title")), "headline"); if(sp) return sp;
    if(!val("p-deck")) return "Add a subheading (deck) — it shows under the headline and on cards.";
    if(!val("p-author")) return "Add the author’s name.";
    if(val("p-date") && !isValidISODate(val("p-date"))) return "Choose a valid publication date.";
    if(!extractStaffBody().length) return "The story body is empty.";
    if(val("p-image") && !safeWebUrl(val("p-image"))) return "The image must be a valid HTTP or HTTPS URL.";
    const imageError = validateImageFile(document.getElementById("p-image-file").files[0]); if(imageError) return imageError;
    return ""; } },
  video: { status: "v-status", read: () => readVideoForm(), check(){
    if(!val("v-title")) return "Add a video title first.";
    const sp = slugProblem(val("v-slug") || slugify(val("v-title")), "title"); if(sp) return sp;
    if(!val("v-deck")) return "Add a short description.";
    if(val("v-date") && !isValidISODate(val("v-date"))) return "Choose a valid publication date.";
    if(val("v-thumb") && !safeWebUrl(val("v-thumb"))) return "The thumbnail must be a valid HTTP or HTTPS URL.";
    if(val("v-source") === "upload"){
      const file = document.getElementById("v-video-file").files[0];
      if(!file && !(editingOriginal.video && safeWebUrl(editingOriginal.video.videoUrl))) return "Choose an MP4 or WebM video file to upload.";
      if(file && !/\.(mp4|webm)$/i.test(file.name)) return "Choose an MP4 or WebM video file.";
      if(file && file.size > 80 * 1024 * 1024) return "Videos must be 80 MB or smaller. Compress the film and try again.";
    } else if(!parseYouTubeId(val("v-youtube"))) return "That doesn’t look like a YouTube link or ID. Paste the full link from the address bar or the Share button.";
    return ""; } },
  photo: { status: "ph-status", read: () => readPhotoForm(), check(){
    if(!val("ph-title")) return "Add a title first.";
    const sp = slugProblem(val("ph-slug") || slugify(val("ph-title")), "title"); if(sp) return sp;
    if(!val("ph-author")) return "Add the artist / photographer’s name.";
    if(val("ph-date") && !isValidISODate(val("ph-date"))) return "Choose a valid publication date.";
    if(!document.getElementById("ph-image-file").files[0] && !val("ph-image")) return "An art piece needs an image — upload one or paste an image URL.";
    if(val("ph-image") && !safeWebUrl(val("ph-image"))) return "The image must be a valid HTTP or HTTPS URL.";
    const imageError = validateImageFile(document.getElementById("ph-image-file").files[0]); if(imageError) return imageError;
    return ""; } },
  event: { status: "ev-status-msg", read: () => readEventForm(), check(){
    if(!val("ev-title")) return "Add a title first.";
    const sp = slugProblem(val("ev-slug") || slugify(val("ev-title")), "title"); if(sp) return sp;
    if(!val("ev-date")) return "Add a start date.";
    if(!isValidISODate(val("ev-date"))) return "Choose a valid start date.";
    if(val("ev-end-date") && !isValidISODate(val("ev-end-date"))) return "Choose a valid end date.";
    if(val("ev-end-date") && val("ev-end-date") < val("ev-date")) return "The end date is before the start date.";
    if(val("ev-image") && !safeWebUrl(val("ev-image"))) return "The image must be a valid HTTP or HTTPS URL.";
    if(val("ev-link") && !safeLinkUrl(val("ev-link"))) return "The event link must be a valid HTTP, HTTPS, mailto or tel URL.";
    const imageError = validateImageFile(document.getElementById("ev-image-file").files[0]); if(imageError) return imageError;
    return ""; } },
  team: { status: "tm-status", read: () => readTeamForm(), check(){
    if(!val("tm-name")) return "Add the member’s name first.";
    const sp = slugProblem(val("tm-slug") || slugify(val("tm-name")), "name"); if(sp) return sp;
    if(!val("tm-role")) return "Add the member’s role.";
    if(!val("tm-team")) return "Choose a team or enter a section name.";
    if(val("tm-team").length > 80) return "Team or section names must be 80 characters or fewer.";
    if(val("tm-order") && !/^-?\d+$/.test(val("tm-order"))) return "Display order must be a whole number.";
    if(val("tm-order") && !Number.isSafeInteger(Number(val("tm-order")))) return "Display order is outside the supported number range.";
    if(val("tm-photo") && !safeWebUrl(val("tm-photo"))) return "The photo must be a valid HTTP or HTTPS URL.";
    const imageError = validateImageFile(document.getElementById("tm-image-file").files[0]); if(imageError) return imageError;
    return ""; } }
};
function prepare(type){
  const c = PUBLISH_CFG[type];
  const problem = c.check();
  if(problem){ showStatus(c.status, "error", "⚠ " + problem); return null; }
  const data = c.read();
  const original = editingOriginal[type];
  if(editingActive[type] && original && original.slug && data.slug !== original.slug){
    showStatus(c.status, "error", `⚠ This editor updates an existing item in place. Keep its original slug (${original.slug}). To use a different slug, create a separate item and migrate its media deliberately.`);
    return null;
  }
  return withExtras(type, data);
}

// ---- "Where will this appear?" hint for the writing categories ----
const WHERE = {
  news: "Appears in the Literature room, The Library and “Fresh across the house”.",
  campus: "Appears in the Literature room and The Library.",
  academics: "Appears in the Philosophy room and The Library.",
  opinion: "Appears on The Open Floor, in the Philosophy room, and in The Library.",
  events: "Appears in Session Notes and The Library."
};
function updateWhere(){ document.getElementById("p-where").textContent = WHERE[document.getElementById("p-category").value] || ""; }
document.getElementById("p-category").addEventListener("change", updateWhere);
updateWhere();

// ---- Urdu story-body editor ----
const urBody = document.getElementById("p-body-ur-editor");
function updateUrCounts(){
  const words = (urBody.innerText || "").trim().split(/\s+/).filter(Boolean).length;
  document.getElementById("pu-counts").textContent = `${words} word${words === 1 ? "" : "s"}`;
}
document.getElementById("pu-heading").addEventListener("mousedown", (e) => e.preventDefault());
document.getElementById("pu-heading").addEventListener("click", () => {
  urBody.focus();
  const cur = (document.queryCommandValue("formatBlock") || "").toLowerCase();
  document.execCommand("formatBlock", false, cur === "h3" ? "p" : "h3");
  updateUrCounts(); renderPreview();
});
initRichText(urBody, {
  buttons: { bold: document.getElementById("pu-bold"), italic: document.getElementById("pu-italic"), link: document.getElementById("pu-link") },
  onChange: () => { updateUrCounts(); }
});
urBody.addEventListener("input", updateUrCounts);

// ---- Draft autosave (this browser only) ----
const DRAFT_KEY = (t) => "ss_editor_draft_v2_" + t;
const DRAFT_FORMS = { post: "post-form", video: "video-form", photo: "photo-form", event: "event-form", team: "team-form" };
Object.entries(DRAFT_FORMS).forEach(([type, formId]) => {
  const form = document.getElementById(formId);
  const actions = form && form.querySelector(".gh-actions");
  if(actions && !actions.querySelector(`[data-action="startNewItem"][data-arg="${type}"]`)){
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-secondary";
    button.dataset.action = "startNewItem";
    button.dataset.arg = type;
    button.textContent = "+ New item";
    button.title = "Clear this form and start a new item";
    actions.prepend(button);
  }
  if(form) form.addEventListener("reset", () => {
    setTimeout(() => {
      editingActive[type] = false;
      editingOriginal[type] = null;
      form.querySelectorAll('input[id$="-slug"]').forEach(field => { delete field.dataset.manual; });
      if(type === "video"){
        clearVideoFilePreview();
        showCurrentVideo("");
        setVideoSource("youtube");
      } else {
        clearImagePreview(type);
        const imageMode = { post: setImageMode, photo: setPhotoImageMode, event: setEventImageMode, team: setTeamImageMode }[type];
        if(imageMode) imageMode("upload");
      }
      if(type === "post"){
        document.getElementById("p-body-editor").replaceChildren();
        document.getElementById("p-body-ur-editor").replaceChildren();
      }
      const urBlock = document.getElementById(UR_BLOCKS[type]);
      if(urBlock) urBlock.open = false;
      const dateFieldId = { post: "p-date", video: "v-date", photo: "ph-date", event: "ev-date" }[type];
      if(dateFieldId){
        const dateField = document.getElementById(dateFieldId);
        if(dateField) dateField.value = localDateISO();
      }
      clearDraft(type);
      if(type === "post"){ updatePbCounts(); updateUrCounts(); renderPreview(); }
      if(type === "video") renderVideoPreview();
      if(type === "photo") renderPhotoPreview();
      if(type === "event") renderEventPreview();
      if(type === "team") renderTeamPreview();
    }, 0);
  });
});
const DRAFT_RTE = { post: ["p-body-editor", "p-body-ur-editor"] };
const DRAFT_TITLE = { post: "p-title", video: "v-title", photo: "ph-title", event: "ev-title", team: "tm-name" };
const DRAFT_LABEL = { post: "Writing", video: "Video", photo: "Art piece", event: "Event", team: "Team member" };
const draftTimers = Object.create(null);
function collectDraft(type){
  const data = {};
  document.getElementById(DRAFT_FORMS[type]).querySelectorAll("input, select, textarea").forEach(el => {
    if(!el.id || el.type === "file" || el.type === "button") return;
    data[el.id] = el.type === "checkbox" ? el.checked : el.value;
  });
  (DRAFT_RTE[type] || []).forEach(id => { data["#" + id] = document.getElementById(id).innerHTML; });
  return data;
}
function saveDraft(type){
  if(!DRAFT_FORMS[type] || !val(DRAFT_TITLE[type])) return;
  try{ localStorage.setItem(DRAFT_KEY(type), JSON.stringify({ t: Date.now(), data: collectDraft(type) })); }catch(e){}
}
function clearDraft(type){ try{ localStorage.removeItem(DRAFT_KEY(type)); }catch(e){} showDraftBanner(); }
function startNewItem(type){
  const formId = DRAFT_FORMS[type];
  const form = formId && document.getElementById(formId);
  if(!form) return;
  const label = DRAFT_LABEL[type] || "item";
  if(!confirm(`Start a new ${label.toLowerCase()}? The current form contents and its saved draft will be cleared. Published content will not be changed.`)) return;
  setMode(type);
  form.reset();
}
function restoreDraft(type){
  if(!DRAFT_FORMS[type]) return;
  let record;
  try{ record = JSON.parse(localStorage.getItem(DRAFT_KEY(type)) || "null"); }catch(e){ record = null; }
  if(!record || !record.data || typeof record.data !== "object" || Array.isArray(record.data)) return;
  setMode(type);
  document.getElementById(DRAFT_FORMS[type]).querySelectorAll('input[id$="-slug"]').forEach(field => { delete field.dataset.manual; });
  Object.entries(record.data).forEach(([id, value]) => {
    if(id.startsWith("#")){
      const editor = document.getElementById(id.slice(1));
      if(editor) editor.innerHTML = safeEditorHTML(value);
      return;
    }
    const field = document.getElementById(id);
    if(!field || field.type === "file" || field.type === "button") return;
    if(field.type === "checkbox") field.checked = value === true || value === "true";
    else if(typeof value === "string" || typeof value === "number") field.value = String(value);
    if(/-slug$/.test(id) && field.value) field.dataset.manual = "true";
  });
  document.getElementById(DRAFT_FORMS[type]).querySelectorAll("input, select, textarea").forEach(field => {
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  });
  if(type === "video") setVideoSource(val("v-source"));
  updatePbCounts(); updateUrCounts(); updateWhere(); renderPreview();
  const block = document.getElementById(UR_BLOCKS[type]);
  if(block) block.open = (UR_FIELDS[type] || []).some(([id]) => val(id)) || (type === "post" && !!(urBody.innerText || "").trim());
  showDraftBanner();
}
function discardDraft(type){ clearDraft(type); }
function showDraftBanner(){
  const bar = document.getElementById("draft-banner");
  const items = Object.keys(DRAFT_FORMS).map(type => {
    try{
      const record = JSON.parse(localStorage.getItem(DRAFT_KEY(type)) || "null");
      if(!record || !record.data || typeof record.data !== "object" || Array.isArray(record.data)) return null;
      return { type, record };
    }catch(e){ return null; }
  }).filter(Boolean);
  if(!items.length){ bar.style.display = "none"; bar.innerHTML = ""; return; }
  bar.style.display = "block";
  bar.innerHTML = items.map(({ type, record }) => {
    const titleValue = record.data[DRAFT_TITLE[type]];
    const title = typeof titleValue === "string" ? titleValue.slice(0, 60) : "Untitled draft";
    const savedAt = Number.isFinite(Number(record.t)) ? new Date(Number(record.t)) : new Date();
    return `
      <div class="draft-banner-row">
        <span>📝 Unsaved <strong>${escapeHtml(DRAFT_LABEL[type])}</strong> draft — “${escapeHtml(title)}” · ${escapeHtml(savedAt.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}</span>
        <span><button type="button" class="btn-secondary" data-action="restoreDraft" data-arg="${type}">Restore</button>
        <button type="button" class="btn-secondary" data-action="discardDraft" data-arg="${type}">Discard</button></span>
      </div>`;
  }).join("");
}
function scheduleDraftSave(type){
  clearTimeout(draftTimers[type]);
  draftTimers[type] = setTimeout(() => saveDraft(type), 700);
}
["input", "change"].forEach(eventName => document.addEventListener(eventName, (event) => {
  const target = event.target;
  const form = target && target.closest ? target.closest("form") : null;
  if(!form) return;
  const type = Object.keys(DRAFT_FORMS).find(key => DRAFT_FORMS[key] === form.id);
  if(type) scheduleDraftSave(type);
}));
showDraftBanner();

// ---- Contributor submissions: choose category / date / slug / featured before approving ----
const PEND_CATS = [["news","Prose & picture stories → Literature"],["campus","Poetry → Literature"],["academics","Reflection / essay → Philosophy"],["opinion","Reader reflection → The Open Floor"],["events","Session recap → Session Notes"]];
function renderPending(){
  const list = document.getElementById("pending-list");
  if(!pendingItems.length){
    list.innerHTML = `<div class="manage-empty">No submissions waiting for review.</div>`;
    return;
  }
  const today = localDateISO();
  list.innerHTML = pendingItems.map(sub => {
    const author = sub && sub.author && typeof sub.author === "object" ? sub.author : {};
    const categoryLabel = labelFromMap("CATEGORY_LABELS", sub && sub.category, sub && sub.category);
    const id = String(sub && sub.id || "");
    return `
    <div class="pending-review-item">
      <div class="pending-review-head">
        <div>
          <h4>${escapeHtml(String(sub && sub.title || "Untitled submission"))}</h4>
          <div class="submission-meta">By ${escapeHtml(String(author.username || "Unknown contributor"))} (${escapeHtml(String(author.email || "no email"))}, ${escapeHtml(String(author.whatsapp || "no WhatsApp"))}) · submitted as ${escapeHtml(categoryLabel)}</div>
        </div>
      </div>
      <p style="font-family:var(--body); font-style:italic; margin:8px 0;">${escapeHtml(String(sub && sub.deck || ""))}</p>
      <div class="pending-review-body">${blockPreviewHTML(sub)}</div>
      <div class="pending-options">
        <label>Publish under
          <select id="pend-cat-${escapeHtml(id)}">${PEND_CATS.map(([value, label]) => `<option value="${value}"${value === (sub && sub.category) ? " selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select></label>
        <label>Publish date <input type="date" id="pend-date-${escapeHtml(id)}" value="${today}"></label>
        <label>URL slug <input type="text" id="pend-slug-${escapeHtml(id)}" value="${escapeHtml(String(sub && (sub.slug || slugify(sub.title)) || ""))}"></label>
        <label class="pend-check"><input type="checkbox" id="pend-feat-${escapeHtml(id)}"> Feature on the homepage</label>
      </div>
      <div class="pending-review-actions">
        <button type="button" class="btn-approve" data-action="approveSubmission" data-arg="${escapeHtml(id)}">✅ Approve &amp; Publish</button>
        <button type="button" class="btn-reject" data-action="rejectSubmission" data-arg="${escapeHtml(id)}">✕ Decline</button>
      </div>
    </div>`;
  }).join("");
}

async function approveSubmission(id){
  const auth = requireAuth("pending-status");
  if(!auth) return;
  const slug = val("pend-slug-" + id);
  const category = val("pend-cat-" + id);
  const publishDate = val("pend-date-" + id);
  if(!SLUG_RE.test(slug)){ showStatus("pending-status", "error", "⚠ The URL slug can only contain lowercase letters, numbers and single hyphens."); return; }
  if(!PEND_CATS.some(([value]) => value === category)){ showStatus("pending-status", "error", "Choose a valid publishing category."); return; }
  if(!isValidISODate(publishDate)){ showStatus("pending-status", "error", "Choose a valid publication date."); return; }
  if(!confirm("Publish this article to the live site?")) return;
  showStatus("pending-status", "working", "Publishing…");
  try{
    const res = await adminFetch("/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id, action: "approve",
        category, date: publishDate, slugOverride: slug,
        featured: document.getElementById("pend-feat-" + id).checked
      })
    });
    const data = await res.json();
    if(!data.ok) throw new Error(data.error || "Couldn't publish this article.");
    showStatus("pending-status", "success", "✅ Published. Your site will rebuild within about a minute.");
    loadPending();
  } catch(e){
    showStatus("pending-status", "error", "⚠ " + e.message);
  }
}

  ["p-date", "v-date", "ph-date", "ev-date"].forEach(id => {
    const field = document.getElementById(id);
    if(field && !field.value) field.value = localDateISO();
  });

  function slugify(str){
    return String(str || "").toLowerCase().trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  /* ============ Login handling ============ */
  /* ============ Staff session (no password is ever stored) ============ */
  // Login sets an HttpOnly cookie that scripts can't read. This object only
  // remembers *whether* we're logged in, for the UI.
  let session = { loggedIn: false, username: "", expiresAt: 0 };
  const IDLE_LIMIT_MS = 30 * 60 * 1000;
  let lastActive = Date.now();
  let idleTimer = null;

  function getAuth(){ return session.loggedIn ? session : null; }

  function setLoginStatusPill(loggedIn){
    const pill = document.getElementById("login-status-pill");
    if(loggedIn){
      const until = session.expiresAt ? new Date(session.expiresAt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      pill.textContent = until ? `Logged in · until ${until}` : "Logged in";
      pill.classList.remove("disconnected");
      pill.classList.add("connected");
    } else {
      pill.textContent = "Not logged in";
      pill.classList.remove("connected");
      pill.classList.add("disconnected");
    }
  }
  function showStatus(elId, type, message){
    const el = document.getElementById(elId);
    if(!el) return null;
    el.className = "publish-status show " + type;
    el.textContent = String(message == null ? "" : message);
    return el;
  }
  function hideStatus(elId){
    const el = document.getElementById(elId);
    if(!el) return;
    el.className = "publish-status";
    el.textContent = "";
  }

  // Same-origin only, cookie attached automatically, CSRF header on every call.
  async function adminFetch(url, init){
    const opts = init || {};
    const res = await fetch(url, {
      ...opts,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(opts.headers || {}), "X-Requested-With": "SoulScriptEditor" }
    });
    if(res.status === 401){
      let code = "";
      try{ code = (await res.clone().json()).code; }catch(e){}
      if(code === "auth") sessionEnded("Your session ended — please log in again.");
    }
    return res;
  }

  // Show the login screen OR the workspace — never both. While logged out the
  // whole workspace is hidden AND inert (can't be focused or clicked).
  function renderGate(){
    const authed = session.loggedIn;
    document.getElementById("login-screen").hidden = authed;
    document.getElementById("login-checking").hidden = true;
    document.getElementById("login-form-wrap").hidden = authed;
    const ws = document.getElementById("workspace");
    ws.hidden = !authed;
    ws.inert = !authed;
    document.body.classList.toggle("is-authed", authed);
    document.getElementById("session-user").textContent = authed && session.username ? `Signed in as ${session.username}` : "";
    if(!authed){
      const pw = document.getElementById("login-password");
      const user = document.getElementById("login-username");
      (user.value ? pw : user).focus({ preventScroll: true });
    }
  }

  function applySession(info){
    session = info && info.loggedIn ? { loggedIn: true, username: info.username || "", expiresAt: info.expiresAt || 0 } : { loggedIn: false, username: "", expiresAt: 0 };
    setLoginStatusPill(session.loggedIn);
    renderGate();
    if(session.loggedIn){ lastActive = Date.now(); startIdleWatch(); }
    else { stopIdleWatch(); }
  }
  function sessionEnded(message){
    applySession(null);
    showStatus("login-status", "error", "🔒 " + message);
    clearSensitiveLists();
  }
  function clearSensitiveLists(){
    pendingItems = [];
    const list = document.getElementById("pending-list"); if(list) list.innerHTML = "";
    const al = document.getElementById("audit-list"); if(al) al.innerHTML = "";
    const count = document.getElementById("pending-count-pill");
    if(count){ count.textContent = "0 pending"; count.classList.remove("connected"); count.classList.add("disconnected"); }
  }

  function startIdleWatch(){
    stopIdleWatch();
    idleTimer = setInterval(() => {
      if(!session.loggedIn) return;
      if(Date.now() - lastActive > IDLE_LIMIT_MS){ doLogout("You were logged out after 30 minutes of inactivity."); return; }
      if(session.expiresAt && Date.now() / 1000 > session.expiresAt){ sessionEnded("Your 4-hour session ended — please log in again."); }
    }, 15000);
  }
  function stopIdleWatch(){ if(idleTimer){ clearInterval(idleTimer); idleTimer = null; } }
  ["pointerdown", "keydown", "input", "scroll"].forEach(ev => document.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true, capture: true }));

  async function doLogin(){
    const username = document.getElementById("login-username").value.trim();
    const password = document.getElementById("login-password").value;
    if(!username || !password){
      showStatus("login-status", "error", "Please enter both a username and password.");
      return;
    }
    showStatus("login-status", "working", "Checking…");
    try{
      const res = await fetch("/api/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "SoulScriptEditor" },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));
      if(data.ok){
        applySession({ loggedIn: true, username: data.username, expiresAt: data.expiresAt });
        const status = showStatus("login-status", "success", "✅ Logged in. You can publish now.");
        if(data.warning && status){
          const warning = document.createElement("strong");
          warning.textContent = `⚠ ${String(data.warning)}`;
          status.append(document.createElement("br"), warning);
        }
        loadPending();
      } else {
        applySession(null);
        showStatus("login-status", "error", data.error || "Incorrect username or password.");
      }
    } catch(e){
      showStatus("login-status", "error", "Couldn't reach the server. Check your internet connection and try again.");
    } finally {
      document.getElementById("login-password").value = "";
    }
  }

  async function doLogout(message){
    try{ await adminFetch("/api/logout", { method: "POST", body: "{}" }); }catch(e){}
    document.getElementById("login-username").value = "";
    document.getElementById("login-password").value = "";
    applySession(null);
    clearSensitiveLists();
    if(typeof message === "string" && message){ showStatus("login-status", "error", "🔒 " + message); }
    else { hideStatus("login-status"); setTimeout(() => location.reload(), 60); }   // explicit logout: wipe everything on screen
  }

  ["login-username", "login-password"].forEach(id => document.getElementById(id).addEventListener("keydown", (e) => { if(e.key === "Enter"){ e.preventDefault(); doLogin(); } }));

  function requireAuth(statusElId){
    if(!session.loggedIn){
      showStatus(statusElId, "error", "⚠ Please log in first.");
      renderGate();
      window.scrollTo({ top: 0 });
      return null;
    }
    return session;
  }

  // On page load: are we already logged in (cookie still valid)? Nothing secret is read back.
  async function bootSession(){
    try{
      const res = await fetch("/api/session", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-Requested-With": "SoulScriptEditor" }, body: "{}" });
      const data = await res.json();
      if(data.ok && data.loggedIn){ applySession(data); loadPending(); return; }
    }catch(e){}
    applySession(null);
  }

  /* ============ File helpers ============ */
  function fileToBase64(file){
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const comma = result.indexOf(",");
        if(comma < 0) reject(new Error("Could not encode the selected file."));
        else resolve(result.slice(comma + 1));
      };
      reader.onerror = () => reject(new Error("Could not read the image file."));
      reader.readAsDataURL(file);
    });
  }

  async function callPublishApi(payload){
    const r = await callPublishApiRaw(payload);
    if(r && r.data && r.data.ok) clearDraft(payload.type);
    return r;
  }

  async function callPublishApiRaw(payload){
    const res = await adminFetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    let data;
    try{ data = await res.json(); } catch(e){ data = { ok:false, error:"Unexpected server response." }; }
    return { status: res.status, data };
  }

  async function uploadVideoFile(file, slug){
    const res = await adminFetch(`/api/video-upload?slug=${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Video-Size": String(file.size) },
      body: file
    });
    const data = await res.json().catch(() => ({}));
    if(!res.ok || !data.ok) throw new Error(data.error || "Video upload failed.");
    return data;
  }

  async function discardVideoUpload(filename){
    if(!filename) return;
    try{
      await adminFetch("/api/video-upload", { method: "DELETE", body: JSON.stringify({ filename }) });
    }catch(e){}
  }

  /* ============ Editor tabs ============ */
  function setMode(mode){
    document.querySelectorAll(".editor-tabs button").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
    document.getElementById("post-shell").style.display = mode === "post" ? "grid" : "none";
    document.getElementById("video-shell").style.display = mode === "video" ? "grid" : "none";
    document.getElementById("photo-shell").style.display = mode === "photo" ? "grid" : "none";
    document.getElementById("event-shell").style.display = mode === "event" ? "grid" : "none";
    document.getElementById("team-shell").style.display = mode === "team" ? "grid" : "none";
  }

  function setImageMode(mode){
    document.querySelectorAll("#post-shell .image-input-toggle button").forEach(b => b.classList.toggle("active", b.dataset.imgmode === mode));
    document.getElementById("p-image-upload-wrap").style.display = mode === "upload" ? "block" : "none";
    document.getElementById("p-image-url-wrap").style.display = mode === "url" ? "block" : "none";
    if(mode === "url"){
      document.getElementById("p-image-file").value = "";
      clearImagePreview("post");
      renderPreview();
    }
  }

  function setPhotoImageMode(mode){
    document.querySelectorAll("#photo-shell .image-input-toggle button").forEach(b => b.classList.toggle("active", b.dataset.imgmode === mode));
    document.getElementById("ph-image-upload-wrap").style.display = mode === "upload" ? "block" : "none";
    document.getElementById("ph-image-url-wrap").style.display = mode === "url" ? "block" : "none";
    if(mode === "url"){
      document.getElementById("ph-image-file").value = "";
      clearImagePreview("photo");
      renderPhotoPreview();
    }
  }

  function setTeamImageMode(mode){
    document.querySelectorAll("#team-shell .image-input-toggle button").forEach(b => b.classList.toggle("active", b.dataset.imgmode === mode));
    document.getElementById("tm-image-upload-wrap").style.display = mode === "upload" ? "block" : "none";
    document.getElementById("tm-image-url-wrap").style.display = mode === "url" ? "block" : "none";
    if(mode === "url"){
      document.getElementById("tm-image-file").value = "";
      clearImagePreview("team");
      renderTeamPreview();
    }
  }

  function setEventImageMode(mode){
    document.querySelectorAll("#event-shell .image-input-toggle button").forEach(b => b.classList.toggle("active", b.dataset.imgmode === mode));
    document.getElementById("ev-image-upload-wrap").style.display = mode === "upload" ? "block" : "none";
    document.getElementById("ev-image-url-wrap").style.display = mode === "url" ? "block" : "none";
    if(mode === "url"){
      document.getElementById("ev-image-file").value = "";
      clearImagePreview("event");
      renderEventPreview();
    }
  }

  document.getElementById("p-image-file").addEventListener("change", (e) => {
    updateImagePreview("post", e.target.files[0]);
    renderPreview();
  });

  document.getElementById("tm-image-file").addEventListener("change", (e) => {
    updateImagePreview("team", e.target.files[0]);
    renderTeamPreview();
  });

  document.getElementById("ph-image-file").addEventListener("change", (e) => {
    updateImagePreview("photo", e.target.files[0]);
    renderPhotoPreview();
  });

  document.getElementById("ev-image-file").addEventListener("change", (e) => {
    updateImagePreview("event", e.target.files[0]);
    renderEventPreview();
  });

  // Auto-slug from title as the user types
  document.getElementById("p-title").addEventListener("input", (e) => {
    if(!document.getElementById("p-slug").dataset.manual){
      document.getElementById("p-slug").value = slugify(e.target.value);
    }
  });
  document.getElementById("p-slug").addEventListener("input", (e) => { e.target.dataset.manual = "true"; });

  document.getElementById("v-title").addEventListener("input", (e) => {
    if(!document.getElementById("v-slug").dataset.manual){
      document.getElementById("v-slug").value = slugify(e.target.value);
    }
  });
  document.getElementById("v-slug").addEventListener("input", (e) => { e.target.dataset.manual = "true"; });

  document.getElementById("ph-title").addEventListener("input", (e) => {
    if(!document.getElementById("ph-slug").dataset.manual){
      document.getElementById("ph-slug").value = slugify(e.target.value);
    }
    renderPhotoPreview();
  });
  document.getElementById("ph-slug").addEventListener("input", (e) => { e.target.dataset.manual = "true"; });
  ["ph-caption","ph-author","ph-date","ph-image","ph-tags"].forEach(id => {
    document.getElementById(id).addEventListener("input", renderPhotoPreview);
  });

  document.getElementById("ev-title").addEventListener("input", (e) => {
    if(!document.getElementById("ev-slug").dataset.manual){
      document.getElementById("ev-slug").value = slugify(e.target.value);
    }
    renderEventPreview();
  });
  document.getElementById("ev-slug").addEventListener("input", (e) => { e.target.dataset.manual = "true"; });
  ["ev-description","ev-date","ev-end-date","ev-time","ev-location","ev-status","ev-link","ev-image"].forEach(id => {
    document.getElementById(id).addEventListener("input", renderEventPreview);
  });

  /* ============ Live preview for event form ============ */
  function renderEventPreview(){
    const mount = document.getElementById("event-preview-mount");
    if(!mount) return;
    const title = document.getElementById("ev-title").value.trim() || "Your Event Title Here";
    const description = document.getElementById("ev-description").value.trim();
    const date = document.getElementById("ev-date").value;
    const endDate = document.getElementById("ev-end-date").value;
    const time = document.getElementById("ev-time").value.trim();
    const location = document.getElementById("ev-location").value.trim();
    const statusField = document.getElementById("ev-status").value;
    const link = safeLinkUrl(document.getElementById("ev-link").value);
    const uploadFile = document.getElementById("ev-image-file").files[0];
    const imgSrc = uploadFile ? safeWebUrl(document.getElementById("ev-image-preview-img").src, true) : safeWebUrl(document.getElementById("ev-image").value);

    const previewEvent = {
      title, description, date: date || localDateISO(),
      endDate: endDate || null, time, location,
      status: statusField === "auto" ? null : statusField,
      link, image: imgSrc
    };
    const active = date ? isEventActive(previewEvent) : true;
    mount.innerHTML = eventCardHTML(previewEvent, active);
  }

  /* ============ Live preview for photo form ============ */
  function renderPhotoPreview(){
    const mount = document.getElementById("photo-preview-mount");
    if(!mount) return;
    const title = document.getElementById("ph-title").value.trim() || "Your Title Here";
    const caption = document.getElementById("ph-caption").value.trim();
    const author = document.getElementById("ph-author").value.trim() || "Soul & Script Media Team";
    const date = document.getElementById("ph-date").value || localDateISO();
    const uploadFile = document.getElementById("ph-image-file").files[0];
    const imgSrc = uploadFile ? safeWebUrl(document.getElementById("ph-image-preview-img").src, true) : safeWebUrl(document.getElementById("ph-image").value);
    mount.innerHTML = `
      <span class="tag-pill">Photo</span>
      <h1 style="font-size:1.5rem; margin:10px 0 6px;">${escapeHtml(title)}</h1>
      ${caption ? `<p class="deck" style="font-size:.95rem;">${escapeHtml(caption)}</p>` : ""}
      <div class="byline" style="margin-bottom:14px;">${escapeHtml(author)} · ${formatDate(date)}</div>
      ${imgSrc ? `<img src="${escapeHtml(imgSrc)}" style="width:100%; border:1px solid var(--rule); border-radius:var(--radius-md);" alt="">` : `<div class="empty-state">No photo added yet.</div>`}
    `;
  }

  /* ============ Live preview for post form ============ */
  const PREVIEW_RAW_BLOCK_RE = /^\s*<(p|h[1-6]|figure|blockquote|ul|ol|div|table)[\s>]/i;

  // Pulls paragraph/heading blocks straight out of the contenteditable body
  // field. Paragraphs keep their sanitized inline formatting (bold/italic/
  // links); this is the same allowlist sanitizeInlineHTML() enforces on
  // write.html, so pasted content can't smuggle anything else in here either.
  function extractStaffBody(){ return extractBody(document.getElementById("p-body-editor")); }

  function extractBody(editorEl){
    const body = [];
    if(!editorEl) return body;
    Array.from(editorEl.childNodes).forEach(node => {
      if(node.nodeType === Node.TEXT_NODE){
        const t = node.textContent.trim();
        if(t) body.push(escapeHtml(t));
        return;
      }
      if(node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toLowerCase();
      if(tag === "h1" || tag === "h2" || tag === "h3"){
        const t = node.textContent.trim();
        if(t) body.push(`<h3>${escapeHtml(t)}</h3>`);
      } else {
        const t = node.textContent.trim();
        if(t) body.push(sanitizeInlineHTML(node.innerHTML));
      }
    });
    return body;
  }

  // The inverse of extractStaffBody() — turns a saved body[] array back into
  // editable content when opening an existing article. Raw block strings
  // (headings) become real elements the moment they're assigned via
  // innerHTML; everything else is already sanitized HTML, so it's safe to
  // drop straight in.
  function bodyArrayToEditorHTML(body){
    if(!Array.isArray(body)) return "";
    return body.map(value => {
      if(typeof value !== "string" || !value.trim()) return "";
      const safe = safeEditorHTML(value);
      if(!safe) return "";
      return PREVIEW_RAW_BLOCK_RE.test(safe) ? safe : `<p>${safe}</p>`;
    }).join("");
  }

  function updatePbCounts(){
    const editorEl = document.getElementById("p-body-editor");
    const words = (editorEl.innerText || "").trim().split(/\s+/).filter(Boolean).length;
    document.getElementById("pb-counts").textContent = `${words} word${words === 1 ? "" : "s"}`;
  }

  function readPostForm(){
    const title = document.getElementById("p-title").value || "Your Headline Here";
    const slug = document.getElementById("p-slug").value || slugify(title) || "untitled";
    const deck = document.getElementById("p-deck").value || "Your subheading will appear here.";
    const author = document.getElementById("p-author").value || "Author Name";
    const date = document.getElementById("p-date").value || localDateISO();
    const readTime = document.getElementById("p-readtime").value || "3 min read";
    const category = document.getElementById("p-category").value;
    const image = document.getElementById("p-image").value.trim();
    const imageCaption = document.getElementById("p-caption").value;
    const tags = document.getElementById("p-tags").value.split(",").map(t => t.trim()).filter(Boolean);
    const featured = document.getElementById("p-featured").checked;
    const body = extractStaffBody();
    const out = { slug, category, featured, title, deck, author, date, readTime, image, imageCaption, tags, body: body.length ? body : ["Your story body will appear here."], ...readUrdu("post") };
    const bodyUr = extractBody(document.getElementById("p-body-ur-editor"));
    if(bodyUr.length) out.body_ur = bodyUr;
    return out;
  }

  function renderPreview(){
    const post = readPostForm();
    const localImage = document.getElementById("p-image-file").files[0];
    post.image = localImage
      ? safeWebUrl(document.getElementById("p-image-preview-img").src, true)
      : safeWebUrl(post.image);
    let dropCapUsed = false;
    const bodyHtml = post.body.map((p) => {
      if(PREVIEW_RAW_BLOCK_RE.test(p)) return p;
      const cls = !dropCapUsed ? ' class="drop-cap"' : '';
      dropCapUsed = true;
      return `<p${cls}>${p}</p>`;
    }).join("");
    document.getElementById("preview-mount").innerHTML = `
      ${cardHTML(post)}
      <div style="margin-top:24px; border-top:2px solid var(--rule-strong); padding-top:16px;">
        <h2 style="font-family:var(--display); font-size:1.4rem; margin:0 0 8px;">${escapeHtml(post.title)}</h2>
        <p style="font-style:italic; color:var(--ink-soft);">${escapeHtml(post.deck)}</p>
        <div class="byline">${escapeHtml(post.author)} · ${formatDate(post.date)} · ${escapeHtml(post.readTime)}</div>
        <div class="article-body" style="max-width:none; padding:0; margin-top:14px; font-size:.95rem;">${bodyHtml}</div>
      </div>`;
  }

  const bodyEditor = document.getElementById("p-body-editor");
  const staffHeadingBtn = document.getElementById("pb-heading");
  staffHeadingBtn.addEventListener("mousedown", (e) => e.preventDefault());
  staffHeadingBtn.addEventListener("click", () => {
    bodyEditor.focus();
    const current = document.queryCommandValue("formatBlock");
    const isHeading = current && current.toLowerCase() === "h3";
    document.execCommand("formatBlock", false, isHeading ? "P" : "H3");
    staffHeadingBtn.classList.toggle("active", !isHeading);
    updatePbCounts();
    renderPreview();
  });
  function updateStaffHeadingState(){
    const current = document.queryCommandValue("formatBlock");
    staffHeadingBtn.classList.toggle("active", !!current && current.toLowerCase() === "h3");
  }
  bodyEditor.addEventListener("keyup", updateStaffHeadingState);
  bodyEditor.addEventListener("mouseup", updateStaffHeadingState);
  bodyEditor.addEventListener("input", () => { updatePbCounts(); renderPreview(); });

  initRichText(bodyEditor, {
    buttons: {
      bold: document.getElementById("pb-bold"),
      italic: document.getElementById("pb-italic"),
      link: document.getElementById("pb-link")
    },
    bubble: {
      root: document.getElementById("format-bubble-staff"),
      bold: document.getElementById("pb-bubble-bold"),
      italic: document.getElementById("pb-bubble-italic"),
      link: document.getElementById("pb-bubble-link")
    },
    langToggle: document.getElementById("pb-lang"),
    onChange: () => { updatePbCounts(); renderPreview(); }
  });

  ["p-category","p-title","p-slug","p-deck","p-author","p-date","p-readtime","p-image","p-caption","p-tags","p-featured"]
    .forEach(id => document.getElementById(id).addEventListener("input", renderPreview));
  renderPreview();

  function readVideoForm(){
    const title = document.getElementById("v-title").value || "Your Video Title";
    const slug = document.getElementById("v-slug").value || slugify(title) || "untitled-video";
    const deck = document.getElementById("v-deck").value || "Your video description will appear here.";
    const author = document.getElementById("v-author").value || "Soul & Script Media Team";
    const date = document.getElementById("v-date").value || localDateISO();
    const uploadMode = document.getElementById("v-source").value === "upload";
    const youtubeId = uploadMode ? "" : parseYouTubeId(document.getElementById("v-youtube").value);
    const videoUrl = uploadMode && editingOriginal.video ? safeWebUrl(editingOriginal.video.videoUrl) : "";
    const customThumb = safeWebUrl(document.getElementById("v-thumb").value);
    const oldUploadedThumbnail = uploadMode && editingOriginal.video && editingOriginal.video.videoUrl
      ? safeWebUrl(editingOriginal.video.thumbnail) : "";
    const thumbnail = customThumb || (youtubeId
      ? `https://img.youtube.com/vi/${youtubeId}/maxresdefault.jpg`
      : oldUploadedThumbnail);
    const tags = document.getElementById("v-tags").value.split(",").map(t => t.trim()).filter(Boolean);
    return { slug, title, deck, author, date, ...(youtubeId ? { youtubeId } : {}), ...(videoUrl ? { videoUrl } : {}), thumbnail, tags, ...readUrdu("video") };
  }

  function renderVideoPreview(){
    const v = readVideoForm();
    document.getElementById("video-preview-mount").innerHTML = videoCardHTML(v);
  }
  ["v-title","v-slug","v-deck","v-author","v-date","v-youtube","v-thumb","v-tags"]
    .forEach(id => document.getElementById(id).addEventListener("input", renderVideoPreview));
  renderVideoPreview();

  const EDITOR_TEAM_GROUPS = {
    founders: "Founders & Co-Founders", editorial: "Editorial Board", media: "Media Team",
    promotion: "Promotional Team", judges: "Judges", communication: "Communication Team", finance: "Finance Team"
  };
  function teamEditorValue(value){
    const raw = String(value || "founders").trim();
    const key = raw.toLowerCase();
    return EDITOR_TEAM_GROUPS[key] || raw;
  }
  function normalizeTeamCategory(value){
    const label = String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").slice(0, 80);
    if(!label) return "";
    const match = Object.entries(EDITOR_TEAM_GROUPS).find(([key, name]) => key === label.toLowerCase() || name.toLowerCase() === label.toLowerCase());
    return match ? match[0] : label;
  }

  function readTeamForm(){
    const name = document.getElementById("tm-name").value || "New Member";
    const slug = document.getElementById("tm-slug").value || slugify(name) || "new-member";
    const role = document.getElementById("tm-role").value || "";
    const team = normalizeTeamCategory(document.getElementById("tm-team").value);
    const orderValue = document.getElementById("tm-order").value.trim();
    const parsedOrder = orderValue ? Number(orderValue) : 10;
    const order = Number.isSafeInteger(parsedOrder) ? parsedOrder : 10;
    const bio = document.getElementById("tm-bio").value || "";
    const photo = document.getElementById("tm-photo").value.trim();
    const cardStyle = document.getElementById("tm-card-style").value;
    return { slug, name, role, team, order, bio, photo, ...(cardStyle !== "auto" ? { cardStyle } : {}), ...readUrdu("team") };
  }

  function renderTeamPreview(){
    const m = readTeamForm();
    const localImage = document.getElementById("tm-image-file").files[0];
    m.photo = localImage
      ? safeWebUrl(document.getElementById("tm-image-preview-img").src, true)
      : safeWebUrl(m.photo);
    const leadershipGroup = ["founders", "editorial"].includes(normalizeTeamCategory(m.team));
    document.getElementById("team-preview-mount").innerHTML = `<div class="team-grid" style="grid-template-columns:1fr;">${teamMemberCardHTML(m, 0, leadershipGroup)}</div>`;
  }
  ["tm-name","tm-slug","tm-role","tm-team","tm-card-style","tm-order","tm-bio","tm-photo"]
    .forEach(id => document.getElementById(id).addEventListener("input", renderTeamPreview));
  document.getElementById("tm-team").addEventListener("change", renderTeamPreview);
  document.getElementById("tm-card-style").addEventListener("change", renderTeamPreview);
  document.getElementById("tm-name").addEventListener("input", (e) => {
    if(!document.getElementById("tm-slug").dataset.manual){
      document.getElementById("tm-slug").value = slugify(e.target.value);
    }
  });
  document.getElementById("tm-slug").addEventListener("input", (e) => { e.target.dataset.manual = "true"; });
  renderTeamPreview();

  function refreshDraftList(){
    const el = document.getElementById("draft-items");
    if(!downloadLog.length){
      el.innerHTML = `<p style="font-family:var(--body); font-size:.9rem; color:var(--steel);">Nothing published yet this session — fill the form above and hit Publish (or Download).</p>`;
      return;
    }
    el.innerHTML = downloadLog.map(it => `
      <div class="draft-item">
        <span>${escapeHtml(it.icon)} ${escapeHtml(it.title)} <span style="opacity:.6; font-family:var(--utility); font-size:12px;">→ ${escapeHtml(it.detail)}</span></span>
      </div>`).join("");
  }
  refreshDraftList();

  function downloadJSON(data, filename){
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  function downloadPost(){
    const post = readPostForm();
    const warn = document.getElementById("p-warning");
    if(!document.getElementById("p-title").value.trim()){ warn.style.display="block"; warn.textContent = "Please add a headline first."; return; }
    if(slugProblem(post.slug, "headline")){ warn.style.display="block"; warn.textContent = slugProblem(post.slug, "headline"); return; }
    if(editingActive.post && editingOriginal.post && post.slug !== editingOriginal.post.slug){ warn.style.display="block"; warn.textContent = `Keep the original slug (${editingOriginal.post.slug}) when exporting an edit. Create a separate item to use a new slug.`; return; }
    if(val("p-date") && !isValidISODate(val("p-date"))){ warn.style.display="block"; warn.textContent = "Choose a valid publication date."; return; }
    if(!extractStaffBody().length){ warn.style.display="block"; warn.textContent = "Please add the story body before downloading."; return; }
    if(document.getElementById("p-image-file").files[0]){ warn.style.display="block"; warn.textContent = "A local image cannot be embedded as a usable URL in this JSON file. Use Publish to Site or provide a hosted image URL."; return; }
    if(post.image && !safeWebUrl(post.image)){ warn.style.display="block"; warn.textContent = "The image must be a valid HTTP or HTTPS URL."; return; }
    warn.style.display="none";
    downloadJSON(post, `${post.slug}.json`);
    downloadLog.unshift({ icon: "📰", title: post.title, detail: `downloaded content/posts/${post.slug}.json` });
    refreshDraftList();
  }

  function downloadVideo(){
    const v = readVideoForm();
    const warn = document.getElementById("v-warning");
    if(!document.getElementById("v-title").value.trim()){ warn.style.display="block"; warn.textContent = "Please add a video title first."; return; }
    if(slugProblem(v.slug, "title")){ warn.style.display="block"; warn.textContent = slugProblem(v.slug, "title"); return; }
    if(editingActive.video && editingOriginal.video && v.slug !== editingOriginal.video.slug){ warn.style.display="block"; warn.textContent = `Keep the original slug (${editingOriginal.video.slug}) when exporting an edit. Create a separate item to use a new slug.`; return; }
    if(val("v-date") && !isValidISODate(val("v-date"))){ warn.style.display="block"; warn.textContent = "Choose a valid publication date."; return; }
    if(val("v-source") !== "upload" && !v.youtubeId){ warn.style.display="block"; warn.textContent = "Add a valid YouTube link or ID before downloading."; return; }
    if(val("v-thumb") && !safeWebUrl(val("v-thumb"))){ warn.style.display="block"; warn.textContent = "The thumbnail must be a valid HTTP or HTTPS URL."; return; }
    if(val("v-source") === "upload" && document.getElementById("v-video-file").files[0]){ warn.style.display="block"; warn.textContent = "Download File Instead only saves the video details. Use Publish to Site to upload the video file."; return; }
    if(val("v-source") === "upload" && !v.videoUrl){ warn.style.display="block"; warn.textContent = "Upload the film with Publish to Site before downloading its details."; return; }
    warn.style.display="none";
    downloadJSON(v, `${v.slug}.json`);
    downloadLog.unshift({ icon: "🎬", title: v.title, detail: `downloaded content/videos/${v.slug}.json` });
    refreshDraftList();
  }

  function readPhotoForm(){
    const title = document.getElementById("ph-title").value || "Untitled Photo";
    const slug = document.getElementById("ph-slug").value || slugify(title) || "untitled-photo";
    const caption = document.getElementById("ph-caption").value || "";
    const author = document.getElementById("ph-author").value || "Soul & Script Media Team";
    const date = document.getElementById("ph-date").value || localDateISO();
    const tags = document.getElementById("ph-tags").value.split(",").map(t => t.trim()).filter(Boolean);
    const image = document.getElementById("ph-image").value.trim();
    return { slug, title, caption, author, date, tags, image, ...readUrdu("photo") };
  }

  function readEventForm(){
    const title = document.getElementById("ev-title").value || "Untitled Event";
    const slug = document.getElementById("ev-slug").value || slugify(title) || "untitled-event";
    const description = document.getElementById("ev-description").value || "";
    const date = document.getElementById("ev-date").value || localDateISO();
    const endDate = document.getElementById("ev-end-date").value || null;
    const time = document.getElementById("ev-time").value || "";
    const location = document.getElementById("ev-location").value || "";
    const statusField = document.getElementById("ev-status").value;
    const status = statusField === "auto" ? null : statusField;
    const link = safeLinkUrl(document.getElementById("ev-link").value);
    const image = document.getElementById("ev-image").value.trim();
    const event = { slug, title, description, date, time, location, link };
    if(endDate) event.endDate = endDate;
    if(status) event.status = status;
    if(image) event.image = image;
    Object.assign(event, readUrdu("event"));
    return event;
  }

  function downloadPhoto(){
    const p = readPhotoForm();
    const warn = document.getElementById("ph-warning");
    if(!document.getElementById("ph-title").value.trim()){ warn.style.display="block"; warn.textContent = "Please add a title first."; return; }
    if(slugProblem(p.slug, "title")){ warn.style.display="block"; warn.textContent = slugProblem(p.slug, "title"); return; }
    if(editingActive.photo && editingOriginal.photo && p.slug !== editingOriginal.photo.slug){ warn.style.display="block"; warn.textContent = `Keep the original slug (${editingOriginal.photo.slug}) when exporting an edit. Create a separate item to use a new slug.`; return; }
    if(val("ph-date") && !isValidISODate(val("ph-date"))){ warn.style.display="block"; warn.textContent = "Choose a valid publication date."; return; }
    if(document.getElementById("ph-image-file").files[0]){ warn.style.display="block"; warn.textContent = "A local image cannot be embedded as a usable URL in this JSON file. Use Publish to Site or provide a hosted image URL."; return; }
    if(!p.image){ warn.style.display="block"; warn.textContent = "Add a hosted image URL before downloading the JSON."; return; }
    if(!safeWebUrl(p.image)){ warn.style.display="block"; warn.textContent = "The image must be a valid HTTP or HTTPS URL."; return; }
    warn.style.display="none";
    downloadJSON(p, `${p.slug}.json`);
    downloadLog.unshift({ icon: "📸", title: p.title, detail: `downloaded content/photos/${p.slug}.json` });
    refreshDraftList();
  }

  function downloadEvent(){
    const ev = readEventForm();
    const warn = document.getElementById("ev-warning");
    if(!document.getElementById("ev-title").value.trim()){ warn.style.display="block"; warn.textContent = "Please add a title first."; return; }
    if(slugProblem(ev.slug, "title")){ warn.style.display="block"; warn.textContent = slugProblem(ev.slug, "title"); return; }
    if(editingActive.event && editingOriginal.event && ev.slug !== editingOriginal.event.slug){ warn.style.display="block"; warn.textContent = `Keep the original slug (${editingOriginal.event.slug}) when exporting an edit. Create a separate item to use a new slug.`; return; }
    if(!document.getElementById("ev-date").value){ warn.style.display="block"; warn.textContent = "Please add a start date first."; return; }
    if(!isValidISODate(ev.date) || (ev.endDate && !isValidISODate(ev.endDate))){ warn.style.display="block"; warn.textContent = "Choose valid event dates."; return; }
    if(ev.endDate && ev.endDate < ev.date){ warn.style.display="block"; warn.textContent = "The end date is before the start date."; return; }
    if(document.getElementById("ev-image-file").files[0]){ warn.style.display="block"; warn.textContent = "A local image cannot be embedded as a usable URL in this JSON file. Use Publish to Site or provide a hosted image URL."; return; }
    if(ev.image && !safeWebUrl(ev.image)){ warn.style.display="block"; warn.textContent = "The image must be a valid HTTP or HTTPS URL."; return; }
    if(val("ev-link") && !safeLinkUrl(val("ev-link"))){ warn.style.display="block"; warn.textContent = "The event link must be a valid HTTP, HTTPS, mailto or tel URL."; return; }
    warn.style.display="none";
    downloadJSON(ev, `${ev.slug}.json`);
    downloadLog.unshift({ icon: "📅", title: ev.title, detail: `downloaded content/events/${ev.slug}.json` });
    refreshDraftList();
  }

  function downloadTeamMember(){
    const m = readTeamForm();
    const warn = document.getElementById("tm-warning");
    if(!document.getElementById("tm-name").value.trim()){ warn.style.display="block"; warn.textContent = "Please add a name first."; return; }
    if(slugProblem(m.slug, "name")){ warn.style.display="block"; warn.textContent = slugProblem(m.slug, "name"); return; }
    if(editingActive.team && editingOriginal.team && m.slug !== editingOriginal.team.slug){ warn.style.display="block"; warn.textContent = `Keep the original slug (${editingOriginal.team.slug}) when exporting an edit. Create a separate item to use a new slug.`; return; }
    if(!m.team){ warn.style.display="block"; warn.textContent = "Choose a team or enter a section name."; return; }
    if(document.getElementById("tm-image-file").files[0]){ warn.style.display="block"; warn.textContent = "A local image cannot be embedded as a usable URL in this JSON file. Use Publish to Site or provide a hosted image URL."; return; }
    if(m.photo && !safeWebUrl(m.photo)){ warn.style.display="block"; warn.textContent = "The photo must be a valid HTTP or HTTPS URL."; return; }
    warn.style.display="none";
    downloadJSON(m, `${m.slug}.json`);
    downloadLog.unshift({ icon: "👤", title: m.name, detail: `downloaded content/team/${m.slug}.json` });
    refreshDraftList();
  }

  /* ============ One-click publish (via /api/publish) ============ */
  async function publishPost(){
    const auth = requireAuth("p-status");
    if(!auth) return;

    if(!document.getElementById("p-title").value.trim()){
      showStatus("p-status", "error", "Please add a headline first.");
      return;
    }
    const post = prepare("post"); if(!post) return;
    if(!post.slug){
      showStatus("p-status", "error", "Please add a headline or slug first.");
      return;
    }

    const btn = document.getElementById("p-publish-btn");
    btn.disabled = true;
    showStatus("p-status", "working", "Publishing…");

    try{
      const uploadFile = document.getElementById("p-image-file").files[0];
      let image = null;
      if(uploadFile){
        const base64 = await fileToBase64(uploadFile);
        image = { filename: uploadFile.name, base64 };
      }

      let { status, data } = await callPublishApi({
        type: "post", data: post, image
      });

      if(status === 409 && data.exists){
        const proceed = confirm(`An article with the slug "${post.slug}" already exists. Publishing will overwrite it. Continue?`);
        if(!proceed){ btn.disabled = false; hideStatus("p-status"); return; }
        showStatus("p-status", "working", "Overwriting…");
        ({ status, data } = await callPublishApi({
          type: "post", data: post, image, confirmOverwrite: true
        }));
      }

      if(!data.ok){
        throw new Error(data.error || "Publish failed.");
      }

      showStatus("p-status", "success", `✅ Published! Your site will rebuild within about a minute — check your homepage shortly.`);
      downloadLog.unshift({ icon: "📰", title: post.title, detail: "published live" });
      refreshDraftList();
      allPosts = allPosts.filter(p => p.slug !== post.slug);
      allPosts.push(post);
      editingOriginal.post = post;
      editingActive.post = true;
      renderManageList();
    } catch(e){
      showStatus("p-status", "error", `⚠ Publish failed: ${e.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  async function publishVideo(){
    const auth = requireAuth("v-status");
    if(!auth) return;

    if(!document.getElementById("v-title").value.trim()){
      showStatus("v-status", "error", "Please add a video title first.");
      return;
    }
    const v = prepare("video"); if(!v) return;
    if(v.youtubeId && !document.getElementById("v-thumb").value.trim()) v.thumbnail = await pickYouTubeThumb(v.youtubeId);

    let confirmOverwrite = false;
    if(allVideos.some(item => item.slug === v.slug)){
      confirmOverwrite = confirm(`A video with the slug "${v.slug}" already exists. Publishing will overwrite it. Continue?`);
      if(!confirmOverwrite) return;
    }

    const btn = document.getElementById("v-publish-btn");
    btn.disabled = true;
    const file = document.getElementById("v-video-file").files[0];
    let uploadedFilename = "";
    // Only delete a completed R2 upload when the publish API explicitly rejects
    // the content. A network/5xx failure is ambiguous: GitHub may already contain
    // the JSON reference, so deleting the video could create a broken live item.
    let safeToDiscardUpload = false;
    showStatus("v-status", "working", file && val("v-source") === "upload" ? "Preparing video upload…" : "Publishing…");

    try{
      if(file && val("v-source") === "upload"){
        const sizeLabel = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
        showStatus("v-status", "working", `Uploading ${sizeLabel} film… keep this page open.`);
        const stored = await uploadVideoFile(file, v.slug);
        uploadedFilename = String(stored.filename || "");
        v.videoUrl = safeWebUrl(stored.videoUrl);
        if(!uploadedFilename || !v.videoUrl) throw new Error("The server did not return a valid uploaded-video reference.");
      }

      showStatus("v-status", "working", "Saving film details…");
      let { status, data } = await callPublishApi({
        type: "video", data: v, confirmOverwrite
      });

      if(status === 409 && data.exists){
        const proceed = confirm(`A video with the slug "${v.slug}" already exists. Publishing will overwrite it. Continue?`);
        if(!proceed){ await discardVideoUpload(uploadedFilename); uploadedFilename = ""; hideStatus("v-status"); return; }
        showStatus("v-status", "working", "Overwriting…");
        ({ status, data } = await callPublishApi({
          type: "video", data: v, confirmOverwrite: true
        }));
      }

      if(!data.ok){
        safeToDiscardUpload = status >= 400 && status < 500;
        throw new Error(data.error || "Publish failed.");
      }

      showStatus("v-status", "success", `✅ Published! Your site will rebuild within about a minute — check your homepage shortly.`);
      downloadLog.unshift({ icon: "🎬", title: v.title, detail: "published live" });
      refreshDraftList();
      allVideos = allVideos.filter(x => x.slug !== v.slug);
      allVideos.push(v);
      editingOriginal.video = v;
      editingActive.video = true;
      document.getElementById("v-video-file").value = "";
      clearVideoFilePreview();
      showCurrentVideo(v.videoUrl || "");
      setVideoSource(val("v-source"));
      renderManageList();
    } catch(e){
      if(uploadedFilename && safeToDiscardUpload) await discardVideoUpload(uploadedFilename);
      showStatus("v-status", "error", `⚠ Publish failed: ${e.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  async function publishPhoto(){
    const auth = requireAuth("ph-status");
    if(!auth) return;

    if(!document.getElementById("ph-title").value.trim()){
      showStatus("ph-status", "error", "Please add a title first.");
      return;
    }
    const uploadFile = document.getElementById("ph-image-file").files[0];
    const p = prepare("photo"); if(!p) return;
    if(!uploadFile && !p.image){
      showStatus("ph-status", "error", "Please add a photo — upload one or paste an image URL.");
      return;
    }
    if(!p.slug){
      showStatus("ph-status", "error", "Please add a title or slug first.");
      return;
    }

    const btn = document.getElementById("ph-publish-btn");
    btn.disabled = true;
    showStatus("ph-status", "working", "Publishing…");

    try{
      let image = null;
      if(uploadFile){
        const base64 = await fileToBase64(uploadFile);
        image = { filename: uploadFile.name, base64 };
      }

      let { status, data } = await callPublishApi({
        type: "photo", data: p, image
      });

      if(status === 409 && data.exists){
        const proceed = confirm(`A photo with the slug "${p.slug}" already exists. Publishing will overwrite it. Continue?`);
        if(!proceed){ btn.disabled = false; hideStatus("ph-status"); return; }
        showStatus("ph-status", "working", "Overwriting…");
        ({ status, data } = await callPublishApi({
          type: "photo", data: p, image, confirmOverwrite: true
        }));
      }

      if(!data.ok){
        throw new Error(data.error || "Publish failed.");
      }

      showStatus("ph-status", "success", `✅ Published! Your site will rebuild within about a minute — check your homepage shortly.`);
      downloadLog.unshift({ icon: "📸", title: p.title, detail: "published live" });
      refreshDraftList();
      allPhotos = allPhotos.filter(x => x.slug !== p.slug);
      allPhotos.push(p);
      editingOriginal.photo = p;
      editingActive.photo = true;
      renderManageList();
    } catch(e){
      showStatus("ph-status", "error", `⚠ Publish failed: ${e.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  async function publishEvent(){
    const auth = requireAuth("ev-status-msg");
    if(!auth) return;

    if(!document.getElementById("ev-title").value.trim()){
      showStatus("ev-status-msg", "error", "Please add a title first.");
      return;
    }
    if(!document.getElementById("ev-date").value){
      showStatus("ev-status-msg", "error", "Please add a start date first.");
      return;
    }
    const uploadFile = document.getElementById("ev-image-file").files[0];
    const ev = prepare("event"); if(!ev) return;
    if(!ev.slug){
      showStatus("ev-status-msg", "error", "Please add a title or slug first.");
      return;
    }

    const btn = document.getElementById("ev-publish-btn");
    btn.disabled = true;
    showStatus("ev-status-msg", "working", "Publishing…");

    try{
      let image = null;
      if(uploadFile){
        const base64 = await fileToBase64(uploadFile);
        image = { filename: uploadFile.name, base64 };
      }

      let { status, data } = await callPublishApi({
        type: "event", data: ev, image
      });

      if(status === 409 && data.exists){
        const proceed = confirm(`An event with the slug "${ev.slug}" already exists. Publishing will overwrite it. Continue?`);
        if(!proceed){ btn.disabled = false; hideStatus("ev-status-msg"); return; }
        showStatus("ev-status-msg", "working", "Overwriting…");
        ({ status, data } = await callPublishApi({
          type: "event", data: ev, image, confirmOverwrite: true
        }));
      }

      if(!data.ok){
        throw new Error(data.error || "Publish failed.");
      }

      showStatus("ev-status-msg", "success", `✅ Published! Your site will rebuild within about a minute — check the Events page shortly.`);
      downloadLog.unshift({ icon: "📅", title: ev.title, detail: "published live" });
      refreshDraftList();
      allEvents = allEvents.filter(x => x.slug !== ev.slug);
      allEvents.push(ev);
      editingOriginal.event = ev;
      editingActive.event = true;
      renderManageList();
    } catch(e){
      showStatus("ev-status-msg", "error", `⚠ Publish failed: ${e.message}`);
    } finally {
      btn.disabled = false;
    }
  }

  async function publishTeamMember(){
    const auth = requireAuth("tm-status");
    if(!auth) return;

    if(!document.getElementById("tm-name").value.trim()){
      showStatus("tm-status", "error", "Please add a name first.");
      return;
    }
    const uploadFile = document.getElementById("tm-image-file").files[0];
    const m = prepare("team"); if(!m) return;

    const btn = document.getElementById("tm-publish-btn");
    btn.disabled = true;
    showStatus("tm-status", "working", "Publishing…");

    try{
      let image = null;
      if(uploadFile){
        const base64 = await fileToBase64(uploadFile);
        image = { filename: uploadFile.name, base64 };
      }

      let { status, data } = await callPublishApi({
        type: "team", data: m, image
      });

      if(status === 409 && data.exists){
        const proceed = confirm(`A team member with the slug "${m.slug}" already exists. Publishing will overwrite it. Continue?`);
        if(!proceed){ btn.disabled = false; hideStatus("tm-status"); return; }
        showStatus("tm-status", "working", "Overwriting…");
        ({ status, data } = await callPublishApi({
          type: "team", data: m, image, confirmOverwrite: true
        }));
      }

      if(!data.ok){
        throw new Error(data.error || "Publish failed.");
      }

      showStatus("tm-status", "success", `✅ Published! Your site will rebuild within about a minute — check the Team page shortly.`);
      downloadLog.unshift({ icon: "👤", title: m.name, detail: "published live" });
      refreshDraftList();
      allTeam = allTeam.filter(x => x.slug !== m.slug);
      allTeam.push(m);
      editingOriginal.team = m;
      editingActive.team = true;
      renderManageList();
    } catch(e){
      showStatus("tm-status", "error", `⚠ Publish failed: ${e.message}`);
    } finally {
      btn.disabled = false;
    }
  }
  /* ============ Manage existing content (edit / delete) ============ */
  let allPosts = Array.isArray(window.POSTS) ? window.POSTS.slice() : [];
  let allVideos = Array.isArray(window.VIDEOS) ? window.VIDEOS.slice() : [];
  let allPhotos = Array.isArray(window.PHOTOS) ? window.PHOTOS.slice() : [];
  let allTeam = Array.isArray(window.TEAM) ? window.TEAM.slice() : [];
  let allEvents = Array.isArray(window.EVENTS) ? window.EVENTS.slice() : [];

  document.getElementById("manage-panel-toggle").addEventListener("click", () => {
    const body = document.getElementById("manage-panel-body");
    body.style.display = body.style.display === "none" ? "block" : "none";
  });

  document.getElementById("pending-panel-toggle").addEventListener("click", () => {
    const body = document.getElementById("pending-panel-body");
    body.style.display = body.style.display === "none" ? "block" : "none";
  });

  // escapeHtml() and mimeFromFilename() come from js/lib/format.js;
  // sanitizeInlineHTML() and initRichText() come from js/richtext.js.

  function renderManageList(){
    const q = document.getElementById("manage-search").value.trim().toLowerCase();
    const items = [
      ...allPosts.map(p => ({ ...p, _kind: "post" })),
      ...allVideos.map(v => ({ ...v, _kind: "video" })),
      ...allPhotos.map(p => ({ ...p, _kind: "photo" })),
      ...allEvents.map(e => ({ ...e, _kind: "event" })),
      ...allTeam.map(m => ({ ...m, _kind: "team" }))
    ].filter(it => !q || String(it.title || it.name || "").toLowerCase().includes(q))
     .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

    document.getElementById("manage-count-pill").textContent = `${items.length} item${items.length === 1 ? "" : "s"}`;

    const list = document.getElementById("manage-list");
    if(!items.length){
      list.innerHTML = `<div class="manage-empty">Nothing found. Publish something above, or try a different search.</div>`;
      return;
    }
    const ICONS = { video: "🎬", photo: "📸", post: "📰", team: "👤", event: "📅" };
    const EDIT_FN = { video: "editVideo", photo: "editPhoto", post: "editPost", team: "editTeamMember", event: "editEvent" };
    const DELETE_FN = { video: "confirmDeleteVideo", photo: "confirmDeletePhoto", post: "confirmDeletePost", team: "confirmDeleteTeamMember", event: "confirmDeleteEvent" };
    const META = { video: "Video", photo: "Photo", event: "Event" };
    list.innerHTML = items.map(it => `
      <div class="manage-item">
        <div class="manage-item-info">
          <span class="manage-item-title">${ICONS[it._kind]} ${escapeHtml(it.title || it.name || "Untitled")}</span>
          <span class="manage-item-meta">${escapeHtml(it._kind === "team" ? (it.role || labelFromMap("TEAM_LABELS", it.team)) : ((META[it._kind] || labelFromMap("CATEGORY_LABELS", it.category, it.category)) + " · " + (it.date ? formatDate(it.date) : "")))}</span>
        </div>
        <div class="manage-item-actions">
          <button type="button" class="edit-btn" data-action="${EDIT_FN[it._kind]}" data-arg="${escapeHtml(it.slug)}">Edit</button>
          <button type="button" class="delete-btn" data-action="${DELETE_FN[it._kind]}" data-arg="${escapeHtml(it.slug)}">Delete</button>
        </div>
      </div>`).join("");
  }

  function findPost(slug){ return allPosts.find(p => p.slug === slug); }
  function findVideo(slug){ return allVideos.find(v => v.slug === slug); }
  function findPhoto(slug){ return allPhotos.find(p => p.slug === slug); }
  function findTeamMember(slug){ return allTeam.find(m => m.slug === slug); }
  function findEvent(slug){ return allEvents.find(e => e.slug === slug); }

  function editTeamMember(slug){
    const m = findTeamMember(slug);
    if(!m) return;
    afterEdit("team", m);
    setMode("team");
    document.getElementById("tm-name").value = m.name || "";
    document.getElementById("tm-slug").value = m.slug || "";
    document.getElementById("tm-slug").dataset.manual = "true";
    document.getElementById("tm-role").value = m.role || "";
    document.getElementById("tm-team").value = teamEditorValue(m.team);
    document.getElementById("tm-card-style").value = m.cardStyle || "auto";
    document.getElementById("tm-order").value = m.order ?? 10;
    document.getElementById("tm-bio").value = m.bio || "";
    setTeamImageMode("url");
    document.getElementById("tm-photo").value = m.photo || "";
    document.getElementById("tm-image-file").value = "";
    clearImagePreview("team");
    document.getElementById("tm-image-preview").style.display = "none";
    renderTeamPreview();
    showStatus("tm-status", "working", `Editing "${m.name}" — change what you like, then hit Publish to save.`);
    window.scrollTo({ top: document.getElementById("team-form").getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  }

  async function confirmDeleteTeamMember(slug){
    const m = findTeamMember(slug);
    if(!m) return;
    if(!confirm(`Remove "${m.name}" from the team permanently? This can't be undone from here.`)) return;
    const auth = requireAuth("manage-status");
    if(!auth) return;
    showStatus("manage-status", "working", `Removing "${m.name}"…`);
    try{
      const res = await adminFetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "team", slug })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Delete failed.");
      allTeam = allTeam.filter(x => x.slug !== slug);
      renderManageList();
      showStatus("manage-status", "success", `✅ Removed "${m.name}" from the team. Your site will update within about a minute.`);
      downloadLog.unshift({ icon: "🗑️", title: m.name, detail: "removed from team" });
      refreshDraftList();
    } catch(e){
      showStatus("manage-status", "error", `⚠ Remove failed: ${e.message}`);
    }
  }


  function editPost(slug){
    const post = findPost(slug);
    if(!post) return;
    afterEdit("post", post);
    setMode("post");
    document.getElementById("p-category").value = post.category || "news";
    document.getElementById("p-title").value = post.title || "";
    document.getElementById("p-slug").value = post.slug || "";
    document.getElementById("p-slug").dataset.manual = "true";
    document.getElementById("p-deck").value = post.deck || "";
    document.getElementById("p-author").value = post.author || "";
    document.getElementById("p-date").value = post.date || "";
    document.getElementById("p-readtime").value = post.readTime || "3 min read";
    setImageMode("url");
    document.getElementById("p-image").value = post.image || "";
    document.getElementById("p-image-file").value = "";
    clearImagePreview("post");
    document.getElementById("p-image-preview").style.display = "none";
    document.getElementById("p-caption").value = post.imageCaption || "";
    document.getElementById("p-tags").value = (post.tags || []).join(", ");
    document.getElementById("p-featured").checked = !!post.featured;
    document.getElementById("p-body-editor").innerHTML = bodyArrayToEditorHTML(post.body);
    updatePbCounts();
    renderPreview();
    showStatus("p-status", "working", `Editing "${post.title}" — change what you like, then hit Publish to save (or attach a new image to replace the current one).`);
    window.scrollTo({ top: document.getElementById("post-form").getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  }

  function editVideo(slug){
    const v = findVideo(slug);
    if(!v) return;
    afterEdit("video", v);
    setMode("video");
    document.getElementById("v-title").value = v.title || "";
    document.getElementById("v-slug").value = v.slug || "";
    document.getElementById("v-slug").dataset.manual = "true";
    document.getElementById("v-deck").value = v.deck || "";
    document.getElementById("v-author").value = v.author || "Soul & Script Media Team";
    document.getElementById("v-date").value = v.date || "";
    document.getElementById("v-youtube").value = v.youtubeId || "";
    renderVideoPreview();
    showStatus("v-status", "working", `Editing "${v.title}" — change what you like, then hit Publish to save.`);
    window.scrollTo({ top: document.getElementById("video-form").getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  }

  function editPhoto(slug){
    const p = findPhoto(slug);
    if(!p) return;
    afterEdit("photo", p);
    setMode("photo");
    document.getElementById("ph-title").value = p.title || "";
    document.getElementById("ph-slug").value = p.slug || "";
    document.getElementById("ph-slug").dataset.manual = "true";
    document.getElementById("ph-caption").value = p.caption || "";
    document.getElementById("ph-author").value = p.author || "Soul & Script Media Team";
    document.getElementById("ph-date").value = p.date || "";
    document.getElementById("ph-tags").value = (p.tags || []).join(", ");
    setPhotoImageMode("url");
    document.getElementById("ph-image").value = p.image || "";
    document.getElementById("ph-image-file").value = "";
    clearImagePreview("photo");
    document.getElementById("ph-image-preview").style.display = "none";
    renderPhotoPreview();
    showStatus("ph-status", "working", `Editing "${p.title}" — change what you like, then hit Publish to save (or attach a new photo to replace the current one).`);
    window.scrollTo({ top: document.getElementById("photo-form").getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  }

  function editEvent(slug){
    const ev = findEvent(slug);
    if(!ev) return;
    afterEdit("event", ev);
    setMode("event");
    document.getElementById("ev-title").value = ev.title || "";
    document.getElementById("ev-slug").value = ev.slug || "";
    document.getElementById("ev-slug").dataset.manual = "true";
    document.getElementById("ev-description").value = ev.description || "";
    document.getElementById("ev-date").value = ev.date || "";
    document.getElementById("ev-end-date").value = ev.endDate || "";
    document.getElementById("ev-time").value = ev.time || "";
    document.getElementById("ev-location").value = ev.location || "";
    document.getElementById("ev-status").value = ev.status === "active" || ev.status === "past" ? ev.status : "auto";
    document.getElementById("ev-link").value = ev.link || "";
    setEventImageMode("url");
    document.getElementById("ev-image").value = ev.image || "";
    document.getElementById("ev-image-file").value = "";
    clearImagePreview("event");
    document.getElementById("ev-image-preview").style.display = "none";
    renderEventPreview();
    showStatus("ev-status-msg", "working", `Editing "${ev.title}" — change what you like, then hit Publish to save.`);
    window.scrollTo({ top: document.getElementById("event-form").getBoundingClientRect().top + window.scrollY - 90, behavior: "smooth" });
  }

  async function confirmDeletePost(slug){
    const post = findPost(slug);
    if(!post) return;
    if(!confirm(`Delete "${post.title}" permanently? This can't be undone from here.`)) return;
    const auth = requireAuth("manage-status");
    if(!auth) return;
    showStatus("manage-status", "working", `Deleting "${post.title}"…`);
    try{
      const res = await adminFetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "post", slug })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Delete failed.");
      allPosts = allPosts.filter(p => p.slug !== slug);
      renderManageList();
      const imgNote = data.imagesRemoved ? ` (and ${data.imagesRemoved} photo${data.imagesRemoved === 1 ? "" : "s"} used in it)` : "";
      showStatus("manage-status", "success", `✅ Deleted "${post.title}"${imgNote}. Your site will update within about a minute.`);
      downloadLog.unshift({ icon: "🗑️", title: post.title, detail: "deleted" });
      refreshDraftList();
    } catch(e){
      showStatus("manage-status", "error", `⚠ Delete failed: ${e.message}`);
    }
  }

  async function confirmDeleteVideo(slug){
    const v = findVideo(slug);
    if(!v) return;
    if(!confirm(`Delete video "${v.title}" permanently? This can't be undone from here.`)) return;
    const auth = requireAuth("manage-status");
    if(!auth) return;
    showStatus("manage-status", "working", `Deleting "${v.title}"…`);
    try{
      const res = await adminFetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "video", slug })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Delete failed.");
      allVideos = allVideos.filter(v => v.slug !== slug);
      renderManageList();
      const imgNote = data.imagesRemoved ? ` (and ${data.imagesRemoved} file${data.imagesRemoved === 1 ? "" : "s"} used in it)` : "";
      showStatus("manage-status", "success", `✅ Deleted "${v.title}"${imgNote}. Your site will update within about a minute.`);
      downloadLog.unshift({ icon: "🗑️", title: v.title, detail: "deleted" });
      refreshDraftList();
    } catch(e){
      showStatus("manage-status", "error", `⚠ Delete failed: ${e.message}`);
    }
  }

  async function confirmDeletePhoto(slug){
    const p = findPhoto(slug);
    if(!p) return;
    if(!confirm(`Delete photo "${p.title}" permanently? This can't be undone from here.`)) return;
    const auth = requireAuth("manage-status");
    if(!auth) return;
    showStatus("manage-status", "working", `Deleting "${p.title}"…`);
    try{
      const res = await adminFetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "photo", slug })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Delete failed.");
      allPhotos = allPhotos.filter(x => x.slug !== slug);
      renderManageList();
      const imgNote = data.imagesRemoved ? ` (and ${data.imagesRemoved} file${data.imagesRemoved === 1 ? "" : "s"} used in it)` : "";
      showStatus("manage-status", "success", `✅ Deleted "${p.title}"${imgNote}. Your site will update within about a minute.`);
      downloadLog.unshift({ icon: "🗑️", title: p.title, detail: "deleted" });
      refreshDraftList();
    } catch(e){
      showStatus("manage-status", "error", `⚠ Delete failed: ${e.message}`);
    }
  }

  async function confirmDeleteEvent(slug){
    const ev = findEvent(slug);
    if(!ev) return;
    if(!confirm(`Delete event "${ev.title}" permanently? This can't be undone from here.`)) return;
    const auth = requireAuth("manage-status");
    if(!auth) return;
    showStatus("manage-status", "working", `Deleting "${ev.title}"…`);
    try{
      const res = await adminFetch("/api/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "event", slug })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Delete failed.");
      allEvents = allEvents.filter(x => x.slug !== slug);
      renderManageList();
      const imgNote = data.imagesRemoved ? ` (and ${data.imagesRemoved} file${data.imagesRemoved === 1 ? "" : "s"} used in it)` : "";
      showStatus("manage-status", "success", `✅ Deleted "${ev.title}"${imgNote}. Your site will update within about a minute.`);
      downloadLog.unshift({ icon: "🗑️", title: ev.title, detail: "deleted" });
      refreshDraftList();
    } catch(e){
      showStatus("manage-status", "error", `⚠ Delete failed: ${e.message}`);
    }
  }

  renderManageList();

  /* ============ Contributor submissions (pending review) ============ */
  let pendingItems = [];

  function blockPreviewHTML(sub){
    if(!sub || !Array.isArray(sub.blocks)) return "";
    const allowedImageMimes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif" };
    return sub.blocks.map(block => {
      if(!block || typeof block !== "object") return "";
      if(block.type === "heading") return `<h4 style="margin:0 0 8px;">${escapeHtml(String(block.text || ""))}</h4>`;
      if(block.type === "image"){
        const filename = String(block.filename || "");
        const extension = (filename.split(".").pop() || "").toLowerCase();
        const mime = allowedImageMimes[extension];
        const base64 = typeof block.base64 === "string" ? block.base64 : "";
        if(!mime || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)){
          return `<p class="manage-empty">An image in this submission was blocked because its format or data was invalid.</p>`;
        }
        return `<img src="data:${mime};base64,${base64}" alt="">${block.caption ? `<p style="font-size:.8em;opacity:.7;">${escapeHtml(String(block.caption))}</p>` : ""}`;
      }
      if(typeof block.html === "string" && block.html) return `<p>${sanitizeInlineHTML(block.html)}</p>`;
      return `<p>${escapeHtml(String(block.text || ""))}</p>`;
    }).join("");
  }

  async function loadPending(){
    const auth = requireAuth("pending-status");
    if(!auth) return;
    showStatus("pending-status", "working", "Loading submissions…");
    try{
      const res = await adminFetch("/api/pending", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "pending" })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Couldn't load submissions.");
      pendingItems = Array.isArray(data.items) ? data.items.filter(item => item && typeof item === "object" && item.id != null) : [];
      document.getElementById("pending-count-pill").textContent = `${pendingItems.length} pending`;
      document.getElementById("pending-count-pill").classList.toggle("connected", pendingItems.length > 0);
      document.getElementById("pending-count-pill").classList.toggle("disconnected", pendingItems.length === 0);
      renderPending();
      hideStatus("pending-status");
    } catch(e){
      showStatus("pending-status", "error", "⚠ " + e.message);
    }
  }

  async function rejectSubmission(id){
    const auth = requireAuth("pending-status");
    if(!auth) return;
    const reviewNote = prompt("Optional note for the contributor (they'll see this):", "") || "";
    showStatus("pending-status", "working", "Declining…");
    try{
      const res = await adminFetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "reject", reviewNote })
      });
      const data = await res.json();
      if(!data.ok) throw new Error(data.error || "Couldn't decline this submission.");
      showStatus("pending-status", "success", "Declined.");
      loadPending();
    } catch(e){
      showStatus("pending-status", "error", "⚠ " + e.message);
    }
  }

  bootSession();


/* =========================================================================
   Click routing (the page runs under a strict Content-Security-Policy, so
   there are no inline onclick="" handlers — buttons carry data-action).
   Only the names listed here can ever be triggered.
   ========================================================================= */
const ACTIONS = {
  setMode, setImageMode, setPhotoImageMode, setTeamImageMode, setEventImageMode,
  publishPost, publishVideo, publishPhoto, publishEvent, publishTeamMember,
  downloadPost, downloadVideo, downloadPhoto, downloadEvent, downloadTeamMember,
  doLogin, doLogout: () => doLogout(), loadPending, loadAudit,
  restoreDraft, discardDraft, startNewItem, approveSubmission, rejectSubmission,
  editPost, editVideo, editPhoto, editEvent, editTeamMember,
  confirmDeletePost, confirmDeleteVideo, confirmDeletePhoto, confirmDeleteEvent, confirmDeleteTeamMember
};
document.addEventListener("click", (e) => {
  const target = e.target && e.target.nodeType === Node.ELEMENT_NODE ? e.target : e.target && e.target.parentElement;
  const el = target && target.closest ? target.closest("[data-action]") : null;
  if(!el) return;
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, el.dataset.action) ? ACTIONS[el.dataset.action] : null;
  if(!fn) return;
  e.preventDefault();
  fn(el.dataset.arg);
});
document.getElementById("manage-search").addEventListener("input", () => renderManageList());

/* ---------------- Security log ---------------- */
const AUDIT_LABELS = {
  login_ok: ["Logged in", "ok"], login_fail: ["Failed login attempt", "bad"], login_locked: ["Login blocked — too many attempts", "bad"],
  logout: ["Logged out", ""], publish: ["Published", ""], publish_blocked: ["Blocked unsafe content", "bad"],
  delete: ["Deleted", "warn"], approve: ["Approved a submission", ""], reject: ["Declined a submission", ""]
};
async function loadAudit(){
  if(!requireAuth("audit-status")) return;
  showStatus("audit-status", "working", "Loading…");
  try{
    const res = await adminFetch("/api/audit", { method: "POST", body: "{}" });
    const data = await res.json();
    if(!data.ok) throw new Error(data.error || "Couldn't load the log.");
    hideStatus("audit-status");
    const list = document.getElementById("audit-list");
    if(!data.available){
      list.innerHTML = `<p class="helper-text">The security log needs a Cloudflare KV namespace. Bind one named <code>ADMIN_STATE</code> (or reuse <code>SUBMISSIONS</code>) in Settings → Functions → KV namespace bindings. Events are also written to the Cloudflare function logs.</p>`;
      return;
    }
    if(!Array.isArray(data.items) || !data.items.length){ list.innerHTML = `<p class="helper-text">Nothing recorded yet.</p>`; return; }
    list.innerHTML = `<table class="guide-table"><thead><tr><th>When</th><th>What</th><th>Details</th><th>From</th></tr></thead><tbody>${data.items.map(it => {
      const auditEntry = Object.prototype.hasOwnProperty.call(AUDIT_LABELS, it.evt) ? AUDIT_LABELS[it.evt] : null;
      const [label, tone] = auditEntry || [String(it.evt || "Unknown event"), ""];
      const detail = [it.type, it.slug || it.id, it.why].filter(Boolean).join(" · ");
      return `<tr class="audit-${tone}"><td>${escapeHtml(new Date(it.t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }))}</td><td>${escapeHtml(label)}</td><td>${escapeHtml(detail)}</td><td>${escapeHtml(it.ip || "")}</td></tr>`;
    }).join("")}</tbody></table>`;
  }catch(e){
    showStatus("audit-status", "error", "⚠ " + e.message);
  }
}
document.getElementById("audit-panel").addEventListener("toggle", (e) => { if(e.target.open && session.loggedIn) loadAudit(); });
