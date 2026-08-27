const apiKey = process.env.NVIDIA_API_KEY || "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";

const modelsToTest = [
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "meta/llama-3.1-405b-instruct",
  "meta/llama-3.2-90b-vision-instruct",
  "deepseek-ai/deepseek-r1",
  "meta/llama3-70b-instruct",
  "mistralai/mistral-large-2-instruct"
];

async function testModel(model) {
  try {
    const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: 'Hello' }],
        max_tokens: 20
      })
    });
    const text = await res.text();
    console.log(`Model [${model}]: Status ${res.status} -> ${text.slice(0, 150)}`);
  } catch (err) {
    console.error(`Model [${model}] Error:`, err.message);
  }
}

async function runAll() {
  for (const m of modelsToTest) {
    await testModel(m);
  }
}

runAll();
