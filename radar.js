"use strict";

const $ = (id) => document.getElementById(id);
const RANGE = 24;
const KEY = "radar-ia:favorites:v1";
const labels = {
  enlaces: "Enlaces disponibles",
  pago: "Recurso de pago",
  creador: "Se pide al creador",
  reel: "Reel original"
};
const selection = { category: "", favorites: false, limit: RANGE };
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
let items = [];
let categories = [];
let byId = new Map();
let favorites = new Set();
let openedId;
let opener;
let toastTimer;

function textElement(tag, content, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}

function button(content, className, callback) {
  const node = textElement("button", content, className);
  node.type = "button";
  node.addEventListener("click", callback);
  return node;
}

function externalLink(href, label, className) {
  const node = textElement("a", label, className);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

function normalize(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function storedFavorites() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "[]");
    return new Set(Array.isArray(value) ? value.filter((id) => byId.has(id)) : []);
  } catch {
    return new Set();
  }
}

function notify(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 3600);
}

function setBookmarkAppearance(node, id) {
  const saved = favorites.has(id);
  node.setAttribute("aria-pressed", String(saved));
  node.setAttribute("aria-label", (saved ? "Quitar de guardados: " : "Guardar ficha: ") + byId.get(id).title);
}

function renderFavorites() {
  $("favorite-total").textContent = favorites.size ? String(favorites.size) : "";
  $("favorites").setAttribute("aria-pressed", String(selection.favorites));
  document.querySelectorAll(".bookmark[data-id]").forEach((node) => {
    setBookmarkAppearance(node, node.dataset.id);
  });
  if (openedId) {
    const saved = favorites.has(openedId);
    $("save").setAttribute("aria-pressed", String(saved));
    $("save").textContent = saved ? "Quitar de guardados" : "Guardar ficha";
  }
}

function toggleFavorite(id) {
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  try {
    localStorage.setItem(KEY, JSON.stringify([...favorites]));
  } catch {
    notify("Guardado durante esta visita.");
  }
  if (selection.favorites) render();
  else renderFavorites();
}

function showLibrary(focusSearch = false) {
  $("explorar").scrollIntoView({ block: "start" });
  if (focusSearch) $("search").focus({ preventScroll: true });
}

function setCategory(category) {
  selection.category = category;
  selection.limit = RANGE;
  render();
}

function resetFilters() {
  selection.favorites = false;
  $("search").value = "";
  $("status").value = "";
  $("sort").value = "catalogo";
  setCategory("");
}

function renderCategories() {
  const entries = [{ id: "", label: "Todas", count: items.length }, ...categories];
  $("categories").replaceChildren(...entries.map((category) => {
    const node = button(null, "cat", () => setCategory(category.id));
    node.dataset.category = category.id;
    node.setAttribute("aria-pressed", String(selection.category === category.id));
    node.append(textElement("span", null, "dot"), textElement("span", category.label), textElement("small", category.count));
    node.firstChild.setAttribute("aria-hidden", "true");
    return node;
  }));
}

function tagsFor(item, max = item.tags.length) {
  return item.tags.slice(0, max).map((tag) => textElement("span", tag));
}

function makeCard(item) {
  const card = textElement("article", null, "card");
  card.dataset.category = item.category;
  const view = () => showItem(item.id);
  const cover = button(null, "cover", view);
  cover.setAttribute("aria-label", "Ver reel y ficha de " + item.title);
  const play = textElement("span", null, "cover-play");
  play.setAttribute("aria-hidden", "true");
  play.append(textElement("span", null, "triangle"));
  cover.append(textElement("span", item.categoryLabel, "cover-label"), play);

  const body = textElement("div", null, "card-main");
  const received = item.received && item.status !== "pago";
  const status = textElement("span", received ? "Material recibido" : labels[item.status], "status");
  status.dataset.state = received ? "enlaces" : item.status;
  const heading = textElement("h3");
  heading.append(button(item.title, null, view));
  const tags = textElement("div", null, "tags");
  tags.append(...tagsFor(item, 3));
  const bookmark = button(null, "bookmark", () => toggleFavorite(item.id));
  bookmark.dataset.id = item.id;
  bookmark.append(textElement("span"));
  setBookmarkAppearance(bookmark, item.id);
  const footer = textElement("div", null, "card-footer");
  const linkCount = item.publicCount;
  const footerText = linkCount ? linkCount + (linkCount === 1 ? " enlace público" : " enlaces públicos")
    : item.received ? "Entrega privada" : "Ficha del reel";
  footer.append(textElement("small", footerText), bookmark);
  body.append(status, heading, textElement("p", item.summary), tags, footer);
  card.append(cover, body);
  return card;
}

function filteredItems() {
  const words = normalize($("search").value).trim().split(/\s+/).filter(Boolean);
  const status = $("status").value;
  const statusMatches = (item) => {
    if (status === "enlaces") return item.publicCount > 0;
    if (status === "recibidos") return item.received;
    if (status === "creador" && item.received) return false;
    return !status || item.status === status;
  };
  const matches = items.filter((item) => (
    (!selection.category || item.category === selection.category) &&
    (!selection.favorites || favorites.has(item.id)) &&
    statusMatches(item) &&
    words.every((word) => item.search.includes(word))
  ));
  if ($("sort").value === "titulo") matches.sort((a, b) => collator.compare(a.title, b.title));
  if ($("sort").value === "enlaces") matches.sort((a, b) => b.publicCount - a.publicCount);
  return matches;
}

function render() {
  const matches = filteredItems();
  const visible = matches.slice(0, selection.limit);
  const category = categories.find((entry) => entry.id === selection.category);
  $("results-title").textContent = selection.favorites ? "Tus guardados" : (category?.label || "Todos los reels");
  $("results-count").textContent = visible.length < matches.length ?
    visible.length + " de " + matches.length + " fichas" :
    matches.length + (matches.length === 1 ? " ficha" : " fichas");
  $("grid").setAttribute("aria-busy", "false");
  $("grid").replaceChildren(...visible.map(makeCard));
  $("more").hidden = visible.length >= matches.length;
  $("empty").hidden = matches.length > 0;
  const noSaved = selection.favorites && !favorites.size;
  $("empty-title").textContent = noSaved ? "Aún no tienes fichas guardadas" : "No hay fichas con esos filtros";
  $("empty-message").textContent = noSaved ? "Pulsa el marcador de una ficha para añadirla a tus guardados de este navegador." : "Prueba con otro tema o vuelve al catálogo.";
  renderCategories();
  renderFavorites();
  setListAddress();
}

function setListAddress() {
  const url = new URL(location.href);
  if (selection.category) url.searchParams.set("categoria", selection.category);
  else url.searchParams.delete("categoria");
  if (openedId) url.searchParams.set("reel", openedId);
  else url.searchParams.delete("reel");
  if (url.href !== location.href) history.replaceState(null, "", url);
}

function showItem(id) {
  const item = byId.get(id);
  if (!item) return;
  const dialog = $("detail");
  if (!dialog.open) opener = document.activeElement;
  openedId = item.id;
  $("detail-category").textContent = item.categoryLabel + " · " +
    (item.received && item.status !== "pago" ? "Material recibido" : labels[item.status]);
  $("detail-title").textContent = item.title;
  $("summary").textContent = item.summary;
  $("tags").replaceChildren(...tagsFor(item));
  $("note").textContent = item.note;
  $("note").hidden = !item.note;
  $("visual").textContent = item.visual;
  $("visual-section").hidden = !item.visual || item.visual === item.summary;
  const narrated = item.audio?.state === "voice";
  $("audio-section").open = false;
  $("audio-section").hidden = !narrated;
  $("audio-text").textContent = item.audio?.text || "";
  $("audio-status").hidden = narrated;
  $("audio-status").textContent = item.audio?.state === "no_track"
    ? "El archivo analizado no tiene pista de audio."
    : item.audio?.state === "no_voice"
      ? "La transcripción automática no detectó voz clara en este reel."
      : "Transcripción de audio no disponible.";
  $("screen-section").open = false;
  $("screen-section").hidden = !item.screenText;
  const screenNotes = item.screenKind === "notes";
  $("screen-label").textContent = screenNotes ? "Notas de pantalla" : "Texto extraído de la pantalla";
  $("screen-caption").textContent = screenNotes
    ? "Observaciones de los fotogramas revisados."
    : "Lectura automática de fotogramas. Algunos rótulos pueden aparecer incompletos.";
  $("screen-text").textContent = item.screenText || "";
  const frame = textElement("iframe");
  const sourceType = item.source.includes("/reel/") ? "reel" : "p";
  frame.src = "https://www.instagram.com/" + sourceType + "/" + item.id + "/embed/";
  frame.title = "Reel de Instagram: " + item.title;
  frame.allow = "encrypted-media; picture-in-picture; fullscreen";
  frame.allowFullscreen = true;
  frame.referrerPolicy = "strict-origin-when-cross-origin";
  $("media").replaceChildren(frame, externalLink(item.source, "Abrir en Instagram", "button"));
  const resourceRow = (resource) => {
    const link = externalLink(resource.url);
    const host = resource.access === "note" ? "TXT" : resource.host || new URL(resource.url).hostname;
    link.append(textElement("span", resource.title), textElement("small", host.replace(/^www\./, "")));
    const li = textElement("li");
    li.append(link);
    return li;
  };
  $("resources-title").textContent = item.received ? "Material recibido" : "Recursos de la ficha";
  $("links").replaceChildren(...item.publicResources.map(resourceRow));
  $("private-links").replaceChildren(...item.privateResources.map(resourceRow));
  $("private-resources").open = false;
  $("private-resources").hidden = !item.privateResources.length;
  $("restricted-resource-note").hidden = item.publicCount > 0 || !item.privateResources.length;
  $("cta").hidden = item.received || (!item.cta && item.publicCount > 0);
  $("cta").textContent = item.cta ?
    "Palabra indicada por el creador en el reel: «" + item.cta + "»." :
    "El contenido de esta ficha está en el reel original.";
  renderFavorites();
  setListAddress();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".dialog-scroll").scrollTop = 0;
}

async function share(id) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  if (id) url.searchParams.set("reel", id);
  try {
    await navigator.clipboard.writeText(url.href);
    notify("Enlace copiado.");
  } catch {
    notify("No se pudo copiar automáticamente. Selecciona el enlace de la barra de direcciones.");
  }
}

function bind() {
  document.querySelectorAll("[data-mode='explorar']").forEach((button) => {
    button.addEventListener("click", () => {
      if (selection.favorites) resetFilters();
      showLibrary(button.classList.contains("primary"));
    });
  });
  $("favorites").addEventListener("click", () => {
    selection.favorites = !selection.favorites;
    $("search").value = "";
    $("status").value = "";
    setCategory("");
    showLibrary();
  });
  $("share-site").addEventListener("click", () => share());
  $("feature").addEventListener("click", () => showItem("DgZyJxLTl4r"));
  $("search").addEventListener("input", () => { selection.limit = RANGE; render(); });
  for (const id of ["status", "sort"]) {
    $(id).addEventListener("change", () => { selection.limit = RANGE; render(); });
  }
  $("reset").addEventListener("click", resetFilters);
  $("more").addEventListener("click", () => {
    const previous = $("grid").children.length;
    selection.limit += RANGE;
    render();
    $("grid").children[previous]?.querySelector("button")?.focus({ preventScroll: true });
  });
  $("detail-close").addEventListener("click", () => $("detail").close());
  $("detail").addEventListener("close", () => {
    $("media").replaceChildren();
    openedId = undefined;
    setListAddress();
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  });
  $("detail").addEventListener("click", (event) => {
    if (event.target === $("detail")) $("detail").close();
  });
  $("save").addEventListener("click", () => { if (openedId) toggleFavorite(openedId); });
  $("share-detail").addEventListener("click", () => share(openedId));
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !$("detail").open && !event.target.matches("input,textarea,select,[contenteditable]")) {
      event.preventDefault();
      showLibrary(true);
    }
  });
}

async function start() {
  const response = await fetch("./catalogo-publico.json?v=5");
  if (!response.ok) throw new Error("Catálogo no disponible");
  const catalog = await response.json();
  items = catalog.items;
  categories = catalog.categories;
  for (const item of items) {
    item.attachments ??= [];
    item.publicResources = [...item.attachments.filter((link) => link.access !== "private"), ...item.links];
    item.privateResources = item.attachments.filter((link) => link.access === "private");
    item.publicCount = item.publicResources.length;
    const titles = [...item.links, ...item.attachments].map((link) => link.title);
    item.search = normalize([item.title, item.categoryLabel, item.summary, item.visual, item.note, item.cta, ...item.tags, ...titles].join(" "));
    byId.set(item.id, item);
  }
  $("stat-reels").textContent = String(items.length);
  $("stat-categories").textContent = String(categories.length);
  $("stat-links").textContent = String(items.reduce((total, row) => total + row.publicCount, 0));
  favorites = storedFavorites();
  const params = new URLSearchParams(location.search);
  const sharedId = params.get("reel");
  selection.category = categories.some((cat) => cat.id === params.get("categoria")) ? params.get("categoria") : "";
  bind();
  render();
  if (sharedId) showItem(sharedId);
}

start().catch(() => {
  $("grid").setAttribute("aria-busy", "false");
  $("results-count").textContent = "El catálogo no se pudo cargar.";
  $("empty").hidden = false;
  $("empty-title").textContent = "Recarga la página para volver a intentarlo";
  $("empty-message").textContent = "Puedes descargar el catálogo desde la parte superior.";
  $("reset").hidden = true;
});

