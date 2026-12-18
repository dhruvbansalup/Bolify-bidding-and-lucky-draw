let session = "";
let changed = false;
export function remember(value) {
  if (value) session = value;
}
export function onOtherLogin() {
  if (changed) return;
  changed = true;
  window.dispatchEvent(new Event("bolify-replaced"));
}
window.addEventListener("storage", (e) => {
  if (e.key === "bolify.login" && session && e.newValue !== session)
    onOtherLogin();
});
export async function api(path, data) {
  const headers = { "Content-Type": "application/json" };
  if (session) headers["X-Bolify-Session"] = session;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const r = await fetch(path, {
      method: data === undefined ? "GET" : "POST",
      cache: "no-store",
      headers,
      body: JSON.stringify(data),
      signal: controller.signal,
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok)
      throw Object.assign(
        new Error(
          typeof out.detail === "string"
            ? out.detail
            : "Check your entries and try again.",
        ),
        { status: r.status },
      );
    const sid = r.headers.get("X-Bolify-Session");
    if (sid || path.startsWith("/api/logout")) {
      session = sid || "";
      try {
        localStorage.setItem("bolify.login", session);
      } catch {}
    } else if (out.session) {
      if (session && session !== out.session) onOtherLogin();
      else remember(out.session);
    }
    return out;
  } finally {
    clearTimeout(timeout);
  }
}
export const wsUrl = (path) =>
  (location.protocol === "https:" ? "wss://" : "ws://") + location.host + path;
export const pathFor = (code) => "/api/rooms/" + code;
export const invite = (code) => location.origin + "/b/" + code;
