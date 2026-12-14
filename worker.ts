import {
  buildPairedStrikes,
  calculateMaxPainCurve,
  computeSummaryFromPaired,
  buildSupportResistance,
  buildBuildupSummary,
} from "./server/analysis";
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
      if (url.pathname === "/api/analytics" && request.method === "GET") {
        const tradeDate = url.searchParams.get("tradeDate") || "";
        const expiryDate = url.searchParams.get("expiryDate") || "";
        const instrument = url.searchParams.get("instrument") || "NIFTY 50";
        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(tradeDate) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(expiryDate)) {
          return json({ error: "Valid tradeDate and expiryDate (YYYY-MM-DD) are required." }, 400, cors);
        }
        const [raw, day] = await Promise.all([
          env.MOTI_DB.prepare(`SELECT * FROM mq_option_chain WHERE trade_date = ? AND expiry_date = ? AND instrument = ? ORDER BY strike_price ASC`).bind(tradeDate, expiryDate, instrument).all(),
          env.MOTI_DB.prepare(`SELECT spot_price FROM mq_trading_days WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`).bind(tradeDate, expiryDate, instrument).first<{spot_price:number|null}>(),
        ]);
        const spot = day?.spot_price ?? null;
        const { paired, atmStrike } = buildPairedStrikes((raw.results || []) as never[], spot);
        const { curve, maxPainStrike } = calculateMaxPainCurve(paired);
        const summary = computeSummaryFromPaired(tradeDate, expiryDate, instrument, spot, paired, atmStrike, maxPainStrike);
        const sr = buildSupportResistance(paired, summary.total_ce_oi, summary.total_pe_oi);
        return json({
          summary, strikes: paired, max_pain_curve: curve,
          support_levels: sr.supportLevels, resistance_levels: sr.resistanceLevels,
          concentration_zones: sr.concentrationZones, significant_additions: sr.significantAdditions,
          significant_unwindings: sr.significantUnwindings, buildup_summary: buildBuildupSummary(paired),
        }, 200, cors);
      }
      if (url.pathname === "/api/option-chain" && request.method === "GET") {
        const tradeDate = url.searchParams.get("tradeDate") || "";
        const expiryDate = url.searchParams.get("expiryDate") || "";
        const instrument = url.searchParams.get("instrument") || "NIFTY 50";
        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(tradeDate) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(expiryDate)) {
          return json({ error: "Valid tradeDate and expiryDate are required." }, 400, cors);
        }
        const [raw, day] = await Promise.all([
          env.MOTI_DB.prepare(`SELECT * FROM mq_option_chain WHERE trade_date = ? AND expiry_date = ? AND instrument = ? ORDER BY strike_price ASC`).bind(tradeDate, expiryDate, instrument).all(),
          env.MOTI_DB.prepare(`SELECT spot_price FROM mq_trading_days WHERE trade_date = ? AND expiry_date = ? AND instrument = ?`).bind(tradeDate, expiryDate, instrument).first<{spot_price:number|null}>(),
        ]);
        const { paired, atmStrike } = buildPairedStrikes((raw.results || []) as never[], day?.spot_price ?? null);
        const { maxPainStrike } = calculateMaxPainCurve(paired);
        const summary = computeSummaryFromPaired(tradeDate, expiryDate, instrument, day?.spot_price ?? null, paired, atmStrike, maxPainStrike);
        const sr = buildSupportResistance(paired, summary.total_ce_oi, summary.total_pe_oi);
        const search = (url.searchParams.get("search") || "").trim();
        const min = Number(url.searchParams.get("minStrike"));
        const max = Number(url.searchParams.get("maxStrike"));
        const sortBy = url.searchParams.get("sortBy") || "strike_price";
        const desc = url.searchParams.get("sortDir") === "desc";
        const pageSize = Math.min(200, Math.max(5, Number(url.searchParams.get("pageSize")) || 25));
        const requestedPage = Math.max(1, Number(url.searchParams.get("page")) || 1);
        const value = (r: typeof paired[number]): number => {
          const fields: Record<string, number> = {
            strike_price: r.strike_price, total_oi: r.total_oi,
            ce_oi: r.ce?.oi ?? -Infinity, ce_change_in_oi: r.ce?.change_in_oi ?? -Infinity,
            ce_volume: r.ce?.volume ?? -Infinity, ce_iv: r.ce?.iv ?? -Infinity, ce_ltp: r.ce?.ltp ?? -Infinity,
            pe_oi: r.pe?.oi ?? -Infinity, pe_change_in_oi: r.pe?.change_in_oi ?? -Infinity,
            pe_volume: r.pe?.volume ?? -Infinity, pe_iv: r.pe?.iv ?? -Infinity, pe_ltp: r.pe?.ltp ?? -Infinity,
          };
          return fields[sortBy] ?? r.strike_price;
        };
        let rows = paired.filter(r => (!search || String(r.strike_price).includes(search)) &&
          (!Number.isFinite(min) || r.strike_price >= min) && (!Number.isFinite(max) || r.strike_price <= max));
        rows = rows.sort((a,b) => (value(a)-value(b)) * (desc ? -1 : 1) || a.strike_price-b.strike_price);
        const totalRows = rows.length, totalPages = Math.max(1, Math.ceil(totalRows/pageSize));
        const page = Math.min(requestedPage,totalPages);
        return json({ summary, rows: rows.slice((page-1)*pageSize,page*pageSize),
          pagination:{page,pageSize,totalRows,totalPages} }, 200, cors);
      }
      if (url.pathname === "/api/historical/trend" && request.method === "GET") {
        const expiryDate = url.searchParams.get("expiryDate") || "";
        const instrument = url.searchParams.get("instrument") || "NIFTY 50";
        if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(expiryDate)) return json({error:"Valid expiryDate (YYYY-MM-DD) is required."},400,cors);
        const rows = await env.MOTI_DB.prepare(`SELECT td.trade_date, td.spot_price, ms.total_ce_oi, ms.total_pe_oi,
          ms.total_ce_oi_change, ms.total_pe_oi_change, ms.total_ce_volume, ms.total_pe_volume,
          ms.pcr_oi, ms.pcr_volume, ms.max_pain, ms.highest_ce_oi_strike, ms.highest_pe_oi_strike
          FROM mq_trading_days td LEFT JOIN mq_market_summary ms ON td.trade_date=ms.trade_date
          AND td.expiry_date=ms.expiry_date AND td.instrument=ms.instrument
          WHERE td.expiry_date=? AND td.instrument=? ORDER BY td.trade_date ASC`).bind(expiryDate,instrument).all();
        return json({expiry_date:expiryDate,instrument,points:rows.results || []},200,cors);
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
