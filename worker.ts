export interface Env {
  MOTI_DB: D1Database;
  ALLOWED_ORIGINS?: string;
}

const DEFAULT_SETTINGS = {
  default_instrument: "NIFTY 50",
  default_duplicate_policy: "skip",
  table_page_size: 25,
  atm_range_default: 15,
};

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

function corsHeaders(request: Request, env: Env): Headers {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean);
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
  });
  if (allowed.includes(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

async function getSettings(db: D1Database) {
  const result = await db.prepare("SELECT key, value FROM mq_app_settings").all<{key:string;value:string}>();
  const values = new Map((result.results || []).map((row) => [row.key, row.value]));
  const duplicate = values.get("default_duplicate_policy");
  return {
    default_instrument: values.get("default_instrument") || DEFAULT_SETTINGS.default_instrument,
    default_duplicate_policy: duplicate === "replace" || duplicate === "cancel" || duplicate === "skip" ? duplicate : "skip",
    table_page_size: Number(values.get("table_page_size")) || DEFAULT_SETTINGS.table_page_size,
    atm_range_default: Number(values.get("atm_range_default")) || DEFAULT_SETTINGS.atm_range_default,
  };
}

async function context(db: D1Database) {
  const [days, expiries, counts, settings] = await Promise.all([
    db.prepare(`SELECT trade_date, expiry_date, instrument, spot_price FROM mq_trading_days
      ORDER BY instrument ASC, expiry_date ASC, trade_date DESC`).all(),
    db.prepare("SELECT instrument, expiry_date FROM mq_expiry_master ORDER BY instrument ASC, expiry_date ASC").all<{instrument:string;expiry_date:string}>(),
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM mq_option_chain) AS total_records,
      (SELECT COUNT(*) FROM mq_trading_days) AS total_days,
      (SELECT COUNT(*) FROM mq_expiry_master) AS total_expiries,
      (SELECT COUNT(*) FROM mq_upload_history) AS total_uploads`).first(),
    getSettings(db),
  ]);
  const tradingDays = days.results || [];
  const instrumentSet = new Set<string>([settings.default_instrument]);
  for (const row of expiries.results || []) instrumentSet.add(row.instrument);
  for (const row of tradingDays as Array<{instrument:string}>) instrumentSet.add(row.instrument);
  const expiriesByInstrument: Record<string, Array<{instrument:string;expiry_date:string;trade_dates:string[]}>> = {};
  for (const instrument of instrumentSet) {
    const dates = new Set<string>();
    for (const row of expiries.results || []) if (row.instrument === instrument) dates.add(row.expiry_date);
    for (const row of tradingDays as Array<{instrument:string;expiry_date:string}>) {
      if (row.instrument === instrument) dates.add(row.expiry_date);
    }
    expiriesByInstrument[instrument] = [...dates].sort().map((expiry_date) => ({
      instrument, expiry_date,
      trade_dates: (tradingDays as Array<{instrument:string;expiry_date:string;trade_date:string}>)
        .filter((row) => row.instrument === instrument && row.expiry_date === expiry_date)
        .map((row) => row.trade_date).sort().reverse(),
    }));
  }
  return {
    instruments: [...instrumentSet].sort(),
    expiries_by_instrument: expiriesByInstrument,
    trading_days: tradingDays,
    settings,
    db_stats: counts || {total_records:0,total_days:0,total_expiries:0,total_uploads:0},
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        await env.MOTI_DB.prepare("SELECT 1").first();
        return json({ ok: true, database: "cloudflare-d1", namespace: "mq_" }, 200, cors);
      }
      if (url.pathname === "/api/context" && request.method === "GET") {
        return json(await context(env.MOTI_DB), 200, cors);
      }
      if (url.pathname === "/api/settings" && request.method === "GET") {
        return json(await getSettings(env.MOTI_DB), 200, cors);
      }
      if (url.pathname === "/api/settings" && request.method === "PUT") {
        const body = await request.json() as Record<string, unknown>;
        const entries: Array<[string,string]> = [];
        if (typeof body.default_instrument === "string" && body.default_instrument.trim()) entries.push(["default_instrument", body.default_instrument.trim()]);
        if (["skip","replace","cancel"].includes(String(body.default_duplicate_policy))) entries.push(["default_duplicate_policy", String(body.default_duplicate_policy)]);
        if (typeof body.table_page_size === "number" && body.table_page_size >= 10) entries.push(["table_page_size", String(Math.min(200, Math.round(body.table_page_size)))]);
        if (typeof body.atm_range_default === "number" && body.atm_range_default >= 5) entries.push(["atm_range_default", String(Math.min(50, Math.round(body.atm_range_default)))]);
        for (const [key, value] of entries) {
          await env.MOTI_DB.prepare(`INSERT INTO mq_app_settings (key,value,updated_at) VALUES (?, ?, datetime('now'))
            ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')`).bind(key,value).run();
        }
        return json(await getSettings(env.MOTI_DB), 200, cors);
      }
      return json({ error: "Endpoint not yet migrated to D1.", path: url.pathname }, 501, cors);
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "D1 request failed" }, 500, cors);
    }
  },
};
