// @ts-check
// Rendering for the Ice Breaker page. Plain ES module, no build step.
// Every value from the server goes in through textContent, never innerHTML.

/**
 * @typedef {object} ProcessResponse
 * @property {"fixture" | "live"} mode
 * @property {{ name: string, headline?: string, pictureUrl?: string, profileUrl: string, fictional: boolean }} person
 * @property {string} summary
 * @property {string[]} facts
 * @property {string[]} iceBreakers
 * @property {{ profiles: string, posts: string | null, xUsername: string | null, postCount: number }} sources
 * @property {string[]} warnings
 */

/**
 * @param {ParentNode} root
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(root, id) {
  const el = root.querySelector(`#${id}`);
  if (!el) throw new Error(`Missing #${id}`);
  return /** @type {HTMLElement} */ (el);
}

/**
 * @param {HTMLElement} element
 * @param {string[]} items
 * @param {"ul" | "ol"} [tag]
 */
export function fillList(element, items, tag = "ul") {
  const doc = element.ownerDocument;
  const list = doc.createElement(tag);
  for (const item of items) {
    const li = doc.createElement("li");
    li.textContent = item;
    list.appendChild(li);
  }
  element.replaceChildren(list);
}

/**
 * Only http(s) and inline image data are allowed as picture sources.
 * @param {string | undefined} url
 */
export function safeImageUrl(url) {
  if (!url) return "";
  if (url.startsWith("data:image/")) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

/**
 * @param {ParentNode} root
 * @param {{ mode: string, model: string | null, fixtureNames: string[] }} info
 */
export function renderInfo(root, info) {
  const banner = byId(root, "mode-banner");
  if (info.mode === "fixture") {
    const names = info.fixtureNames.join(" or ");
    const model = info.model ? ` Model: ${info.model}.` : "";
    banner.textContent = `Fixture mode: fictional people and sample data, no live lookups.${model} Try ${names}.`;
    banner.hidden = false;
  } else {
    banner.textContent = "";
    banner.hidden = true;
  }
}

/**
 * @param {ParentNode} root
 * @param {ProcessResponse} data
 */
export function renderResult(root, data) {
  const picture = /** @type {HTMLImageElement} */ (byId(root, "profile-pic"));
  const src = safeImageUrl(data.person.pictureUrl);
  picture.hidden = !src;
  picture.src = src;
  picture.alt = `Profile picture of ${data.person.name}`;

  byId(root, "person-name").textContent = data.person.name;
  byId(root, "person-headline").textContent = data.person.headline ?? "";
  const label = byId(root, "person-label");
  label.textContent = data.person.fictional ? "Fictional person (fixture data)" : "";
  label.hidden = !data.person.fictional;

  byId(root, "summary").textContent = data.summary;
  fillList(byId(root, "facts"), data.facts);
  fillList(byId(root, "ice-breakers"), data.iceBreakers, "ol");

  const postsNote = data.sources.xUsername
    ? `${data.sources.postCount} recent posts from @${data.sources.xUsername} (${data.sources.posts})`
    : "no posts";
  byId(root, "sources").textContent = `Sources: profile from ${data.sources.profiles}, ${postsNote}.`;

  const warnings = byId(root, "warnings");
  warnings.textContent = data.warnings.join(" ");
  warnings.hidden = data.warnings.length === 0;

  byId(root, "error").hidden = true;
  byId(root, "result").hidden = false;
}

/**
 * @param {ParentNode} root
 * @param {string} message
 */
export function renderError(root, message) {
  const error = byId(root, "error");
  error.textContent = message;
  error.hidden = false;
  byId(root, "result").hidden = true;
}

/**
 * @param {ParentNode} root
 * @param {boolean} busy
 */
export function setBusy(root, busy) {
  byId(root, "spinner").hidden = !busy;
  /** @type {HTMLButtonElement} */ (byId(root, "magic-button")).disabled = busy;
}

/**
 * Wires the form. `fetchImpl` is injectable for tests.
 * @param {Document} doc
 * @param {typeof fetch} [fetchImpl]
 */
export function init(doc, fetchImpl = fetch) {
  const form = /** @type {HTMLFormElement} */ (byId(doc, "name-form"));

  fetchImpl("/api/info")
    .then((r) => (r.ok ? r.json() : null))
    .then((info) => info && renderInfo(doc, info))
    .catch(() => undefined);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = String(new FormData(form).get("name") ?? "");
    setBusy(doc, true);
    byId(doc, "result").hidden = true;
    byId(doc, "error").hidden = true;
    try {
      const response = await fetchImpl("/process", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        renderError(doc, body?.error?.message ?? `Request failed (HTTP ${response.status}).`);
        return;
      }
      renderResult(doc, body);
    } catch {
      renderError(doc, "Could not reach the server.");
    } finally {
      setBusy(doc, false);
    }
  });
}
