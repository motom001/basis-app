/**
 * What a page of the manual does in the browser: the search field, a WAI-ARIA combobox whose index loads when somebody
 * goes to it, and the marks of the navigation. layout.mjs joins this file with search.mjs into one classic script.
 */
import { excerpt, find, pieces, wordsOf } from "./search.mjs";

const box = document.querySelector("[data-search]");
const field = box.querySelector("input");
const list = box.querySelector("[role=listbox]");
const status = box.querySelector("[role=status]");
const words = JSON.parse(box.dataset.words);
/** The root of the website: the index names its pages from there. */
let root;
let index;
let loading;
let current = -1;

function load() {
  loading ??= new Promise((done, failed) => {
    const script = document.createElement("script");
    script.src = box.dataset.search;
    script.addEventListener("load", () => {
      index = window.manualIndex;
      root = new URL(index.root, script.src);
      done();
    });
    script.addEventListener("error", () => {
      loading = undefined;
      script.remove();
      failed(new Error("index"));
    });
    document.head.append(script);
  });
  return loading;
}

const options = () => [...list.querySelectorAll("[role=option]")];

function marked(tag, text, found) {
  const element = document.createElement(tag);
  for (const [part, hit] of pieces(text, found)) {
    if (!hit) element.append(part);
    else element.append(Object.assign(document.createElement("mark"), { textContent: part }));
  }
  return element;
}

function close() {
  box.classList.remove("is-open");
  field.setAttribute("aria-expanded", "false");
  field.removeAttribute("aria-activedescendant");
  current = -1;
}

function choose(next) {
  const all = options();
  if (all.length === 0) return;
  all[current]?.setAttribute("aria-selected", "false");
  current = (next + all.length) % all.length;
  all[current].setAttribute("aria-selected", "true");
  all[current].scrollIntoView({ block: "nearest" });
  field.setAttribute("aria-activedescendant", all[current].id);
}

function show() {
  const found = wordsOf(field.value);
  if (found.length === 0) {
    status.textContent = "";
    list.replaceChildren();
    return close();
  }
  if (!index) return;
  const { count, hits } = find(index, field.value);
  current = -1;
  field.removeAttribute("aria-activedescendant");
  const say = count > hits.length ? words.best : count === 1 ? words.foundOne : words.found;
  status.textContent = count
    ? say.replace("{count}", String(count)).replace("{shown}", String(hits.length))
    : words.none;
  // By area, the area of the best place first.
  const parts = [...new Set(hits.map((hit) => hit.page.part))];
  list.replaceChildren(
    ...parts.map((part, number) => {
      const group = document.createElement("div");
      group.role = "group";
      if (part) {
        const name = document.createElement("p");
        name.id = `part-${number}`;
        name.textContent = part;
        group.setAttribute("aria-labelledby", name.id);
        group.append(name);
      }
      group.append(
        ...hits
          .filter((hit) => hit.page.part === part)
          .map((hit) => {
            const link = document.createElement("a");
            link.id = `hit-${hits.indexOf(hit)}`;
            link.role = "option";
            link.tabIndex = -1;
            link.setAttribute("aria-selected", "false");
            link.href = new URL(hit.page.path + (hit.anchor ? `#${hit.anchor}` : ""), root).href;
            const name = hit.anchor ? `${hit.page.title} › ${hit.heading}` : hit.page.title;
            link.append(
              marked("strong", name, found),
              marked("span", excerpt(hit.text, found), found),
            );
            return link;
          }),
      );
      return group;
    }),
  );
  list.hidden = count === 0;
  box.classList.add("is-open");
  field.setAttribute("aria-expanded", String(count > 0));
}

const start = () =>
  load().then(show, () => {
    box.classList.add("is-open");
    status.textContent = words.failed;
  });

box.hidden = false;
field.addEventListener("focus", start);
field.addEventListener("input", () => (index ? show() : start()));
field.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown") choose(current + 1);
  else if (event.key === "ArrowUp") choose(current < 0 ? -1 : current - 1);
  else if (event.key === "Enter") (options()[current] ?? options()[0])?.click();
  else if (event.key === "Escape" && box.classList.contains("is-open")) close();
  else return;
  event.preventDefault();
});
// A place on the same page: the list has done its work.
list.addEventListener("click", close);
box.addEventListener("focusout", (event) => {
  if (!box.contains(event.relatedTarget)) close();
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest("input, textarea, select, [contenteditable]")) return;
  event.preventDefault();
  field.focus();
});

// The open page is in sight on the left, and the contents close with Escape or a click beside them.
const side = document.querySelector(".ba-site-manual__pages");
const here = side?.querySelector("[aria-current]");
if (here && here.offsetTop > side.clientHeight - 60)
  side.scrollTop = here.offsetTop - side.clientHeight / 2;
const contents = document.querySelector(".ba-site-manual-bar__contents");
document.addEventListener("click", (event) => {
  if (contents && !contents.contains(event.target)) contents.open = false;
});
contents?.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  contents.open = false;
  contents.querySelector("summary").focus();
});

// "On this page" marks the part that is being read.
const inside = [...document.querySelectorAll(".ba-site-manual__inside a")].map((link) => ({
  link,
  heading: document.getElementById(decodeURIComponent(link.hash.slice(1))),
}));
function mark() {
  const read = inside.findLast(({ heading }) => heading.getBoundingClientRect().top < 160);
  for (const { link } of inside)
    if (link === read?.link) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
}
if (inside.length > 0) {
  document.addEventListener("scroll", mark, { passive: true });
  mark();
}
