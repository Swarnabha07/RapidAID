// Preloaded into the seed-script child process by tests/t8/seed-script.test.ts.
// Replaces fetch with a recorder. No request ever leaves the machine.
import { appendFileSync } from "node:fs";

const log = process.env.MOCK_FETCH_LOG;
const existing = new Set((process.env.MOCK_EXISTING || "").split(",").filter(Boolean));
const fail = process.env.MOCK_FAIL === "yes";
const usersExist = process.env.MOCK_USERS_EXIST === "yes";

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const headers = init.headers || {};
  appendFileSync(
    log,
    JSON.stringify({
      url: u,
      method: init.method || "GET",
      authorization: typeof headers.Authorization === "string" ? headers.Authorization.replace(/\S+$/, "<redacted>") : null,
      bodyHasToken: typeof init.body === "string" && init.body.includes("fake-token-for-tests"),
    }) + "\n",
  );
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  if (u.includes("accounts:lookup")) return json(200, usersExist ? { users: [{ localId: "existing" }] } : {});
  if (u.includes("accounts:signUp")) return json(200, { localId: "new-uid" });
  if (u.includes("accounts:update")) return json(200, {});
  const m = u.match(/documents\/([^?]+)\?documentId=([^&]+)/);
  if (m) {
    if (fail) return json(500, { error: "boom" });
    return existing.has(decodeURIComponent(m[2])) ? json(409, { error: "exists" }) : json(200, {});
  }
  return json(500, { error: "unexpected url" });
};
