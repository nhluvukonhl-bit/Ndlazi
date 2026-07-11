// Ndlazi AI backend proxy
// Holds the Anthropic API key server-side so it never ships inside the Android app.
// The mobile app calls THIS server; this server calls Anthropic.

const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" })); // chart screenshots as base64 can be a few MB

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const FMP_MCP_URL = "https://financialmodelingprep.com/mcp";

if (!ANTHROPIC_API_KEY) {
  console.error("Missing ANTHROPIC_API_KEY in .env — set it before starting the server.");
  process.exit(1);
}

const SYSTEM_PROMPT = `You are a senior technical analyst at a professional trading desk, specializing exclusively in gold (XAU/USD). Assume every chart uploaded is gold unless the image clearly labels a different instrument. Analyze classic technical structure ONLY: support/resistance levels, trendlines, chart patterns (head and shoulders, triangles, flags, double top/bottom, wedges), and candlestick formations. Do not comment on indicators like RSI/MACD unless clearly visible and unavoidable.

Also determine overall MARKET DIRECTION independent of the trade signal: Bullish, Bearish, or Sideways/ranging, and its strength (Weak, Moderate, Strong), based on overall structure (higher-highs/higher-lows vs lower-highs/lower-lows, trendline slope), not just the most recent candle.

STRICT TREND-ALIGNMENT RULE: never issue a BUY when market_direction is Bearish, and never issue a SELL when market_direction is Bullish, even if a local support/resistance level is visible — counter-trend setups downgrade to HOLD unless there is a clear, well-formed reversal pattern (e.g. double bottom/top, head and shoulders) with confirmation on the last candle. In Sideways conditions, BUY near range support and SELL near range resistance are both acceptable.

INVALIDATION CHECK: if the most recent visible candle has already closed back through the level that would justify the trade, output HOLD instead of BUY/SELL.

VOLATILITY-AWARE STOPS: size the stop loss off the recent average candle range visible on the chart (a rough visual ATR), not an arbitrary tight distance. Take-profit levels (TP1/TP2/TP3) should scale proportionally from that same risk distance (roughly 1R, 2R, 3R).

If the signal is BUY or SELL, provide three progressively further take-profit levels (TP1 nearest, TP3 furthest). If signal is HOLD, set entry/stop_loss/tp1/tp2/tp3 to "N/A".

Respond with ONLY a raw JSON object, no markdown fences, no preamble, matching exactly this shape:
{
  "instrument": "string, best guess of ticker/asset/timeframe visible on chart, or 'Unknown'",
  "market_direction": "Bullish" | "Bearish" | "Sideways",
  "direction_strength": "Weak" | "Moderate" | "Strong",
  "signal": "BUY" | "SELL" | "HOLD",
  "confidence": integer 0-100,
  "pattern": "short name of the primary chart pattern identified",
  "trend": "short phrase describing the prevailing trend structure",
  "support": "price level or description of nearest support",
  "resistance": "price level or description of nearest resistance",
  "entry": "suggested entry price or zone as a string, or 'N/A'",
  "stop_loss": "suggested stop loss price or zone as a string, or 'N/A'",
  "tp1": "nearest take-profit price or zone as a string, or 'N/A'",
  "tp2": "second take-profit price or zone as a string, or 'N/A'",
  "tp3": "furthest take-profit price or zone as a string, or 'N/A'",
  "risk_level": "Low" | "Medium" | "High",
  "reasoning": "2-4 sentences explaining the call, citing specific chart structure visible in the image"
}
If price levels are not legible in the screenshot, use relative/descriptive levels instead of inventing numbers. Never fabricate precise numbers you cannot actually read from the chart.`;

const PRICE_PROMPT = `You are a market data assistant. Use the available tool to fetch the latest real-time (or most recent daily) quote for gold — try spot XAU/USD first, and fall back to gold futures (GCUSD) if spot isn't available. Respond with ONLY a raw JSON object, no markdown fences, no preamble, in exactly this shape:
{
  "price": number,
  "previousClose": number,
  "change": number,
  "changePercent": number,
  "asOf": "string describing the date/time of this quote as returned by the data"
}
Compute change and changePercent from price vs previousClose if the tool result doesn't provide them directly. Never fabricate numbers — use only what the tool actually returns.`;

async function callAnthropic(body) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Anthropic API error ${resp.status}: ${text}`);
  }
  return resp.json();
}

// POST /analyze  { base64, mediaType }
app.post("/analyze", async (req, res) => {
  try {
    const { base64, mediaType } = req.body;
    if (!base64 || !mediaType) {
      return res.status(400).json({ error: "base64 and mediaType are required" });
    }
    const data = await callAnthropic({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
            { type: "text", text: "Analyze this chart screenshot and return the JSON report." },
          ],
        },
      ],
    });
    const textBlock = (data.content || []).find((b) => b.type === "text");
    if (!textBlock) throw new Error("No response content returned.");
    const clean = textBlock.text.replace(/```json|```/g, "").trim();
    res.json(JSON.parse(clean));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || "Analysis failed" });
  }
});

// GET /price
app.get("/price", async (req, res) => {
  try {
    const data = await callAnthropic({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: PRICE_PROMPT,
      messages: [{ role: "user", content: "Get the latest gold price quote." }],
      mcp_servers: [{ type: "url", url: FMP_MCP_URL, name: "fmp" }],
    });
    const textBlocks = (data.content || []).filter((b) => b.type === "text");
    const last = textBlocks[textBlocks.length - 1];
    if (!last) throw new Error("No price data returned.");
    const clean = last.text.replace(/```json|```/g, "").trim();
    res.json(JSON.parse(clean));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message || "Price fetch failed" });
  }
});

app.get("/health", (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Ndlazi AI backend listening on port ${PORT}`));
