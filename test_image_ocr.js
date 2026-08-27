const apiKey = process.env.NVIDIA_API_KEY || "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";

// Tiny 1x1 red PNG base64
const tinyImageBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

const base64Data = tinyImageBase64.split(',')[1];
const mimeType = 'image/png';

async function testImageOCR() {
  const payload = {
    model: "meta/llama-3.2-11b-vision-instruct",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract receipt and invoice details."
          },
          {
            type: "image_url",
            image_url: {
              url: `data:${mimeType};base64,${base64Data}`
            }
          }
        ]
      }
    ],
    max_tokens: 100,
    temperature: 0.1
  };

  const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });

  const text = await res.text();
  console.log("Status:", res.status);
  console.log("Body:", text);
}

testImageOCR();
