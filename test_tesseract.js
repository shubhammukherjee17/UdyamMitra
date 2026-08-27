const Tesseract = require('tesseract.js');

const tinyImageBase64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const buffer = Buffer.from(tinyImageBase64.split(',')[1], 'base64');

Tesseract.recognize(buffer, 'eng')
  .then(({ data: { text } }) => {
    console.log("Tesseract OCR Output:", text);
  })
  .catch(console.error);
