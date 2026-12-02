// Vercel serverless function: POST /api/synthesize
// Keeps your Gemini key on the server. Set these in Vercel -> Settings -> Environment Variables:
//   GEMINI_API_KEY   your Google AI Studio key
//   GEMINI_MODEL     optional, a current Gemini Flash model name (default: gemini-flash-latest)
//   ADMIN_PASSCODE   the passcode you type in Admin -> Settings (blocks strangers from using your quota)
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  if (!process.env.ADMIN_PASSCODE || req.headers["x-admin-key"] !== process.env.ADMIN_PASSCODE)
    return res.status(401).json({ error: "Not authorized. Check the admin passcode in Settings." });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "GEMINI_API_KEY is not set on the server." });

  const { image, mime = "image/jpeg", brands = [], categories = [], tone = "", currency = "$" } = req.body || {};
  if (!image || typeof image !== "string" || image.length > 6_000_000)
    return res.status(400).json({ error: "Missing or too-large image." });

  const cats = Array.isArray(categories) ? categories.slice(0, 30).map(String) : [];
  const known = Array.isArray(brands) ? brands.slice(0, 100).map(String) : [];
  const prompt = `You are a product copywriter for a clothing and accessories store. Look at the product photo and fill in the listing.
Rules:
- name: a refined, appealing product title (max 8 words). No brand in the title unless it is clearly visible on the item.
- brand: only if a logo or label is clearly visible; otherwise an empty string. If it matches one of these known brands, use that exact spelling: ${known.join(", ") || "(none)"}.
- category: the best fit from this list: ${cats.join(", ") || "Clothing, Shoes, Bags, Accessories, Watches"}.
- description: persuasive, 80 to 100 words, in this tone: ${tone || "warm and confident"}. Plain text, no emojis, no hype claims you cannot see in the photo.
- base_price: your estimate of the raw cost / market value as a number in ${currency}. It is only a starting point for the owner to review.
- size_type: "clothing", "shoes" or "none". sizes: sensible default sizes for that type (empty array for none).`;

  const schema = {
    type: "OBJECT",
    properties: {
      name: { type: "STRING" },
      brand: { type: "STRING" },
      category: cats.length ? { type: "STRING", enum: cats } : { type: "STRING" },
      description: { type: "STRING" },
      base_price: { type: "NUMBER" },
      size_type: { type: "STRING", enum: ["clothing", "shoes", "none"] },
      sizes: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["name", "brand", "category", "description", "base_price", "size_type", "sizes"],
  };

  try {
    const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inlineData: { mimeType: mime, data: image } }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.4 },
      }),
    });
    if (!r.ok) return res.status(502).json({ error: `Gemini request failed (${r.status}).` });
    const data = await r.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return res.status(200).json(JSON.parse(text));
  } catch (e) {
    return res.status(502).json({ error: "Could not read the AI response. Try again." });
  }
}
