// Darstellung der In-App-Hilfe. Inhalte stehen in cloud-help-content.mjs (ohne DOM, wiederverwendbar).
// Ein Zustand, ein Rendern: Start → Bereich → Thema, dazu FAQ und Suche. Jeder Wechsel zeigt den Inhalt oben.
import { CATEGORIES, AUDIENCE, TOPICS, FAQ, searchHelp, topicsForView, topicById, plain } from "./cloud-help-content.mjs?v=1.75.0";

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
// [[Beschriftung]] wird als App-Beschriftung hervorgehoben. Nur Textknoten, nie HTML.
const rich = (node, text) => {
  String(text).split(/\[\[(.+?)\]\]/).forEach((part, i) => {
    if (part) node.append(i % 2 ? el("b", "help-label", part) : document.createTextNode(part));
  });
  return node;
};
const button = (cls, text, data) => {
  const b = el("button", cls, text);
  b.type = "button";
  Object.assign(b.dataset, data || {});
  return b;
};

export function createHelpView({ root, context = () => ({}), open = () => false, available = () => true }) {
  const state = { page: "home", id: null, query: "" };
  root.replaceChildren();
  const search = el("input", "help-search");
  search.type = "search";
  search.id = "helpSearch";
  search.placeholder = "Hilfe durchsuchen …";
  search.autocomplete = "off";
  search.setAttribute("aria-label", "Hilfe durchsuchen");
  const nav = el("nav", "help-nav");
  nav.setAttribute("aria-label", "Hilfebereiche");
  const side = el("div", "help-side");
  side.append(search, nav);
  const content = el("div", "help-content");
  const status = el("p", "help-sr");
  status.setAttribute("role", "status");
  root.append(side, content, status);

  const badge = who => (who ? el("span", "help-badge", AUDIENCE[who]) : null);
  const category = id => CATEGORIES.find(c => c.id === id);

  function topicList(topics, { withCategory = false } = {}) {
    const list = el("ul", "help-list");
    for (const t of topics) {
      const item = el("li");
      const b = button("help-row", null, { helpTopic: t.id });
      const text = el("span", "help-row-text");
      const title = el("strong", null, t.title);
      if (t.who) title.append(" ", badge(t.who));
      text.append(title, el("small", null, (withCategory ? category(t.cat).title + " · " : "") + plain(t.summary)));
      b.append(text, el("span", "help-chevron", "›"));
      item.append(b);
      list.append(item);
    }
    return list;
  }

  function faqList(entries) {
    const box = el("div", "help-faq");
    for (const f of entries) {
      const d = el("details");
      d.append(el("summary", null, f.q), rich(el("p"), f.a));
      if (f.topic) d.append(button("help-more-link", "Ausführlich: " + topicById(f.topic).title, { helpTopic: f.topic }));
      box.append(d);
    }
    return box;
  }

  function renderBlock(block) {
    if (block.p) return rich(el("p"), block.p);
    if (block.note) return rich(el("p", "help-note"), block.note);
    if (block.more) {
      const [title, ...paragraphs] = block.more;
      const d = el("details", "help-details");
      if (block.lang) d.lang = block.lang;
      d.append(el("summary", null, title), ...paragraphs.map(p => rich(el("p"), p)));
      return d;
    }
    const list = el(block.steps ? "ol" : "ul", block.steps ? "help-steps" : "help-bullets");
    list.append(...(block.steps || block.list).map(x => rich(el("li"), x)));
    return list;
  }

  const crumbs = (...parts) => {
    const bar = el("div", "help-crumbs");
    bar.append(button("btn small", "‹ Zurück", { helpBack: "1" }), button("help-crumb", "Hilfe", { helpPage: "home" }));
    for (const [text, data] of parts) bar.append(el("span", null, "/"), button("help-crumb", text, data));
    return bar;
  };
  const heading = text => {
    const h = el("h4", "help-heading", text);
    h.tabIndex = -1;
    return h;
  };

  function renderHome() {
    const out = [];
    const view = context().view;
    const here = view ? topicsForView(view) : [];
    if (here.length) {
      const box = el("section", "help-section help-here");
      box.append(el("h4", null, "Passend zu dieser Seite"), topicList(here));
      out.push(box);
    }
    const cats = el("section", "help-section help-categories");
    cats.append(el("h4", null, "Was möchtest du tun?"));
    const grid = el("div", "help-grid");
    for (const c of CATEGORIES) {
      const b = button("help-card", null, { helpCategory: c.id });
      b.append(el("strong", null, c.title), el("small", null, c.sub));
      grid.append(b);
    }
    cats.append(grid);
    const faq = el("section", "help-section");
    faq.append(el("h4", null, "Häufige Fragen"), faqList(FAQ.slice(0, 4)), button("btn small", "Alle Fragen ansehen", { helpPage: "faq" }));
    out.push(cats, faq);
    return out;
  }

  function renderSearch() {
    const found = searchHelp(state.query);
    const total = found.topics.length + found.faq.length;
    status.textContent = total + (" Treffer");
    const out = [heading(total ? "Suchergebnisse" : "Keine Treffer")];
    if (!total) out.push(el("p", null, "Versuche ein anderes Wort, zum Beispiel „Backup“, „Form“ oder „Einladung“."));
    if (found.topics.length) out.push(topicList(found.topics, { withCategory: true }));
    if (found.faq.length) out.push(el("h4", null, "Häufige Fragen"), faqList(found.faq));
    return out;
  }

  function renderTopic(t) {
    const c = category(t.cat);
    const article = el("article", "help-article");
    const head = heading(t.title);
    if (t.who) head.append(" ", badge(t.who));
    article.append(head, rich(el("p", "help-lead"), t.summary), ...t.blocks.map(renderBlock));
    if (t.go && available(t.go, t.who)) article.append(button("btn primary help-go", "Direkt dorthin", { helpGo: t.go }));
    const related = [...(t.related || []).map(topicById), ...TOPICS.filter(x => x.cat === t.cat && x !== t)];
    const more = [...new Set(related)].filter(Boolean).slice(0, 4);
    if (more.length) {
      const box = el("section", "help-section");
      box.append(el("h4", null, "Das könnte auch helfen"), topicList(more));
      article.append(box);
    }
    return [crumbs([c.title, { helpCategory: c.id }]), article];
  }

  function render() {
    for (const b of nav.querySelectorAll("button")) {
      const current = !state.query && (b.dataset.helpCategory
        ? (state.page === "category" && state.id === b.dataset.helpCategory) || (state.page === "topic" && topicById(state.id)?.cat === b.dataset.helpCategory)
        : state.page === b.dataset.helpPage);
      current ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
    }
    let nodes;
    if (state.query) nodes = renderSearch();
    else if (state.page === "topic") nodes = renderTopic(topicById(state.id));
    else if (state.page === "category") {
      const c = category(state.id);
      nodes = [crumbs(), heading(c.title), el("p", "help-lead", c.sub), topicList(TOPICS.filter(t => t.cat === c.id))];
    } else if (state.page === "faq") nodes = [crumbs(), heading("Häufige Fragen"), faqList(FAQ)];
    else nodes = renderHome();
    content.replaceChildren(...nodes);
    root.dataset.page = state.query ? "search" : state.page;
  }

  // Verlauf innerhalb der Hilfe: „Zurück“ führt zur vorherigen Hilfeseite samt Scrollposition.
  const history = [];
  function go(page, id = null, { remember = true, focus = true } = {}) {
    if (remember) history.push({ page: state.page, id: state.id, query: state.query, scroll: window.scrollY });
    state.page = page;
    state.id = id;
    state.query = "";
    search.value = "";
    render();
    if (focus) reveal();
  }
  function reveal() {
    const target = content.querySelector(".help-heading") || content;
    // Die fixierte Kopfzeile darf die Überschrift nicht verdecken.
    const header = document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0;
    const top = (content.querySelector(".help-crumbs") || target).getBoundingClientRect().top;
    // Auf schmalen Bildschirmen rückt der gewählte Inhalt immer direkt unter die Kopfzeile.
    const narrow = window.matchMedia("(max-width: 899px)").matches;
    if (top < header || top > header + (narrow ? 40 : window.innerHeight * 0.5)) window.scrollBy({ top: top - header - 10, behavior: "instant" });
    target.focus?.({ preventScroll: true });
  }
  function back() {
    const last = history.pop();
    if (!last) return go("home", null, { remember: false });
    Object.assign(state, { page: last.page, id: last.id, query: last.query });
    search.value = last.query;
    render();
    window.scrollTo({ top: last.scroll, behavior: "instant" });
    content.querySelector(".help-heading")?.focus({ preventScroll: true });
  }

  for (const [label, data] of [["Start", { helpPage: "home" }], ...CATEGORIES.map(c => [c.title, { helpCategory: c.id }]), ["Häufige Fragen", { helpPage: "faq" }]])
    nav.append(button("help-nav-item", label, data));

  root.addEventListener("click", event => {
    const b = event.target.closest("button");
    if (!b || !root.contains(b)) return;
    const { helpTopic, helpCategory, helpPage, helpBack, helpGo } = b.dataset;
    if (helpTopic) go("topic", helpTopic);
    else if (helpCategory) go("category", helpCategory);
    else if (helpPage) go(helpPage);
    else if (helpBack) back();
    else if (helpGo) open(helpGo);
  });
  search.addEventListener("input", () => {
    state.query = search.value.trim();
    render();
  });

  return {
    /** Öffnen aus der App: optional direkt auf einem Thema, sonst Startseite der Hilfe. */
    show(topic) {
      history.length = 0;
      state.query = "";
      search.value = "";
      state.page = topic && topicById(topic) ? "topic" : "home";
      state.id = state.page === "topic" ? topic : null;
      render();
    },
  };
}
