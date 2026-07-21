export function numberToWords(num: number): string {
  const ones = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN',
    'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
  const scales = ['', 'THOUSAND', 'MILLION', 'BILLION'];

  const convertLessThanOneThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? '-' + ones[n % 10] : '');
    return ones[Math.floor(n / 100)] + ' HUNDRED' + (n % 100 !== 0 ? ' ' + convertLessThanOneThousand(n % 100) : '');
  };

  const cleanNum = Math.floor(num);
  const cents = Math.round((num - cleanNum) * 100);

  if (cleanNum === 0) {
    if (cents > 0) {
      return `ZERO AND ${convertLessThanOneThousand(cents)} PAISE ONLY`;
    }
    return 'ZERO ONLY';
  }

  let words = '';
  let scaleIndex = 0;
  let tempNum = cleanNum;

  while (tempNum > 0) {
    const chunk = tempNum % 1000;
    if (chunk !== 0) {
      const chunkWords = convertLessThanOneThousand(chunk);
      words = chunkWords + (scales[scaleIndex] ? ' ' + scales[scaleIndex] : '') + (words ? ' ' + words : '');
    }
    tempNum = Math.floor(tempNum / 1000);
    scaleIndex++;
  }

  let result = words.trim();
  if (cents > 0) {
    result += ' AND ' + convertLessThanOneThousand(cents) + ' PAISE';
  }
  return result + ' ONLY';
}
