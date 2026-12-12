// Only loaded for browser sign-in. The other controls still work from file://.
const provider = "https://nano-gpt.com";
const redirect = location.origin + location.pathname;
const store = "ngpt_oauth:" + location.pathname;
const settings = window.PatchlingSettings || window.localStorage;
const storageHelp = "Allow session storage for sign-in or paste a key for this tab.";
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = count => encode(crypto.getRandomValues(new Uint8Array(count)));

async function register(clientName) {
  const key = "ngpt_client:" + location.pathname;
  const cached = settings.getItem(key);
  if (cached) return cached;
  const response = await fetch(provider + "/oauth/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: clientName, redirect_uris: [redirect], grant_types: ["authorization_code"],
      response_types: ["code"], token_endpoint_auth_method: "none",
    }),
  });
  if (!response.ok) throw new Error("Registration failed (HTTP " + response.status + ").");
  const id = (await response.json()).client_id;
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing client ID.");
  settings.setItem(key, id);
  return id;
}

export async function begin(clientName, hasDraft) {
  if (!crypto.subtle) throw new Error("Open the demo on localhost or HTTPS, or paste a key.");
  const revision = settings.accountRevision;
  try { sessionStorage.getItem(store); } catch { throw new Error(storageHelp); }
  const id = await register(clientName);
  const verifier = random(32), state = random(16);
  const challenge = encode(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  // A key may have been pasted in this tab or another while registering.
  if (revision !== settings.accountRevision || settings.getItem("ngpt_key")) return;
  if (hasDraft() && !confirm("Signing in reloads this page and can clear your work. Cancel and paste a key to keep it. Continue to NanoGPT?")) return;
  try { sessionStorage.setItem(store, JSON.stringify({ verifier, state, id, hash: location.hash })); }
  catch { throw new Error(storageHelp); }
  settings.rememberSignIn?.("ngpt_key");
  const params = new URLSearchParams({
    response_type: "code", client_id: id, redirect_uri: redirect, scope: "api.use models.read",
    state, code_challenge: challenge, code_challenge_method: "S256", invitation_code: "FXrrGWE4",
  });
  location.assign(provider + "/oauth/authorize?" + params);
}

export async function complete() {
  const params = new URLSearchParams(location.search);
  if (!params.has("code") && !params.has("error")) return null;
  const remaining = new URLSearchParams(params);
  for (const key of ["code", "state", "error", "error_description", "error_uri"]) remaining.delete(key);
  const page = redirect + (remaining.size ? "?" + remaining : "");
  history.replaceState(history.state, "", page + location.hash);
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem(store) || "null"); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw new Error(storageHelp);
    sessionStorage.removeItem(store);
  }
  if (!saved?.state || saved.state !== params.get("state")) {
    throw new Error("Sign-in expired. Please try again.");
  }
  sessionStorage.removeItem(store);
  // Keep shared projects and looks local to the tab, even on cancellation.
  if (saved.hash?.startsWith("#")) history.replaceState(history.state, "", page + saved.hash);
  const attempt = settings.signInGuard?.("ngpt_key");
  function checkAccount() {
    if (attempt) attempt.check();
    else if (settings.getItem("ngpt_key")) throw new Error("Sign-in canceled. Kept the newer account.");
  }
  try {
    if (params.has("error")) throw new Error(params.get("error") === "access_denied" ? "Sign-in canceled. Try again or paste a key." : "NanoGPT declined the request.");
    if (!params.get("code")) throw new Error("Missing authorization code.");
    checkAccount();
    const response = await fetch(provider + "/oauth/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", client_id: saved.id, redirect_uri: redirect,
        code: params.get("code"), code_verifier: saved.verifier }),
    });
    if (!response.ok) throw new Error("Token exchange failed (HTTP " + response.status + ").");
    const token = (await response.json()).access_token;
    if (typeof token !== "string" || !token.trim()) throw new Error("NanoGPT returned no key.");
    return token;
  } finally {
    // A rejected request can also be stale. Keep the newer account either way.
    try { checkAccount(); } finally { attempt?.finish(); }
  }
}
