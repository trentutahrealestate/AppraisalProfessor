// Home value estimate for andrewdiazre.com.
// The RentCast key lives in Netlify as RENTCAST_API_KEY. Never put it in this file or in Webflow.
const ALLOWED_ORIGINS = [
  "https://www.andrewdiazre.com",
  "https://andrewdiazre.com",
  "https://andrew-in-utah-county.webflow.io",
];

export default async (req) => {
  const origin = req.headers.get("origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin);
  const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
  if (allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });

  if (!allowed) return reply(403, { error: "Not allowed" });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "Use POST" });

  let address;
  try {
    address = (await req.json()).address;
  } catch {
    return reply(400, { error: "Invalid request" });
  }
  address = typeof address === "string" ? address.trim() : "";
  // Needs a number and a letter. Stops junk before it uses up a paid lookup.
  if (address.length < 8 || address.length > 200 || !/\d/.test(address) || !/[a-z]/i.test(address)) {
    return reply(400, { error: "Enter a full street address" });
  }

  const key = process.env.RENTCAST_API_KEY;
  if (!key) {
    console.error("RENTCAST_API_KEY is not set in Netlify");
    return reply(500, { error: "Estimate unavailable" });
  }

  try {
    const url = "https://api.rentcast.io/v1/avm/value?" + new URLSearchParams({ address });
    const res = await fetch(url, {
      headers: { "X-Api-Key": key, Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      console.error("RentCast status", res.status);
      return reply(res.status === 404 ? 404 : 502, { error: "No estimate for this address" });
    }
    const d = await res.json();
    if (!d.price) return reply(404, { error: "No estimate for this address" });
    return reply(200, {
      formattedAddress: d.subjectProperty?.formattedAddress || address,
      price: d.price,
      priceRangeLow: d.priceRangeLow,
      priceRangeHigh: d.priceRangeHigh,
    });
  } catch (e) {
    console.error("RentCast request failed", e.name);
    return reply(502, { error: "Estimate unavailable" });
  }
};

// At most 5 lookups a minute from one visitor.
export const config = {
  path: "/api/home-estimate",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
