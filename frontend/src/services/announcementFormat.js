const digits = ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'];

export function tokenWords(token) {
  return String(token).split('').map(char => /[0-9]/.test(char) ? digits[Number(char)] : char).join(' ');
}

export function announcementText(order) {
  const words = tokenWords(order.token);
  return `टोकन ${words} से ${order.amount} रुपये मिले। धन्यवाद।`;
}

export function clipNames(order, availableClips = new Set()) {
  const token = String(order.token);
  const amount = Number(order.amount);
  if (!/^\d{4}$/.test(token) || !Number.isInteger(amount) || amount < 1 || amount > 999) return [];
  const sample = `sample-${token}-${amount}.mp3`;
  if (availableClips.has(sample)) return [sample];
  const digitClips = [...token.slice(0, -1)].map(digit => `digit-quick-${digit}.mp3`);
  return ['token-quick.mp3', ...digitClips, `digit-final-${token.at(-1)}.mp3`,
    `amount-${amount}.mp3`, 'thanks.mp3'];
}
