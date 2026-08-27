function parseSafeJSON(rawText) {
  if (!rawText) return {};
  
  // 1. Extract JSON object substring
  const match = rawText.match(/\{[\s\S]*\}/);
  let str = match ? match[0] : rawText;

  // 2. Try standard JSON parse first
  try {
    return JSON.parse(str);
  } catch (e1) {
    // Continue to repair
  }

  // 3. Repair common AI JSON formatting errors:
  // - Replace single quotes with double quotes
  // - Fix unquoted keys like { name: "val" } -> { "name": "val" }
  // - Remove trailing commas
  try {
    let repaired = str
      .replace(/'/g, '"') // single quotes to double quotes
      .replace(/(\{|\,)\s*([a-zA-Z0-9_]+)\s*\:/g, '$1"$2":') // quote unquoted object keys
      .replace(/,\s*(\}|\])/g, '$1'); // remove trailing commas

    return JSON.parse(repaired);
  } catch (e2) {
    // Fallback: Use Regex extraction for individual fields
    const result = {};
    const nameMatch = str.match(/["']?name["']?\s*:\s*["']([^"']+)["']/i);
    if (nameMatch) result.name = nameMatch[1];

    const priceMatch = str.match(/["']?salePrice["']?\s*:\s*([0-9.]+)/i) || str.match(/["']?rate["']?\s*:\s*([0-9.]+)/i);
    if (priceMatch) result.salePrice = parseFloat(priceMatch[1]);

    const purPriceMatch = str.match(/["']?purchasePrice["']?\s*:\s*([0-9.]+)/i);
    if (purPriceMatch) result.purchasePrice = parseFloat(purPriceMatch[1]);

    const taxMatch = str.match(/["']?taxRate["']?\s*:\s*([0-9.]+)/i);
    if (taxMatch) result.taxRate = parseFloat(taxMatch[1]);

    return result;
  }
}

// Test cases
console.log("Test 1 (unquoted keys):", parseSafeJSON('{ name: "Dell Monitor", salePrice: 5000, purchasePrice: 4000 }'));
console.log("Test 2 (single quotes):", parseSafeJSON("{ 'name': 'Mouse', 'salePrice': 300 }"));
console.log("Test 3 (trailing comma):", parseSafeJSON('{ "name": "Keyboard", "salePrice": 800, }'));
