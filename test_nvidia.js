const apiKey = process.env.NVIDIA_API_KEY || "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";

const payload = {
  model: "nvidia/nemotron-3.5-lightning-30b-a3b",
  messages: [
    { role: 'system', content: "You are an AI financial assistant." },
    { role: 'user', content: "Hello from UdyamMitra!" }
  ],
  max_tokens: 50,
  temperature: 0.1
};

fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${apiKey}`
  },
  body: JSON.stringify(payload)
})
.then(res => res.json().then(data => console.log("Status:", res.status, "\nReply:\n", data.choices?.[0]?.message?.content)))
.catch(console.error);
