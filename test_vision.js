const apiKey = process.env.NVIDIA_API_KEY || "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";

const visionModels = [
  "nvidia/neva-22b",
  "meta/llama-3.2-11b-vision-instruct",
  "meta/llama-3.2-90b-vision-instruct",
  "nvidia/nemotron-3.5-lightning-30b-a3b"
];

async function testVision(model) {
  try {
    const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model,
        messages: [{ role: 'user', content: 'Extract details from text: Invoice #123 total 500' }],
        max_tokens: 50
      })
    });
    const text = await res.text();
    console.log(`Vision Model [${model}]: Status ${res.status} -> ${text.slice(0, 150)}`);
  } catch (err) {
    console.error(`Vision Model [${model}] Error:`, err.message);
  }
}

async function run() {
  for (const m of visionModels) {
    await testVision(m);
  }
}

run();
