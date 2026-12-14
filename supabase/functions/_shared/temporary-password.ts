const characterSets = [
  'ABCDEFGHJKLMNPQRSTUVWXYZ',
  'abcdefghijkmnopqrstuvwxyz',
  '23456789',
  '!@#$%&*+-_',
];
const allCharacters = characterSets.join('');

function randomIndex(maximum: number): number {
  const limit = Math.floor(256 / maximum) * maximum;
  while (true) {
    const sample = crypto.getRandomValues(new Uint8Array(1))[0];
    if (sample < limit) return sample % maximum;
  }
}

function randomCharacter(characters: string): string {
  return characters[randomIndex(characters.length)];
}

export function createTemporaryPassword(length = 8): string {
  if (!Number.isInteger(length) || length < 6 || length > 128) {
    throw new RangeError('Temporary password length must be between 6 and 128 characters.');
  }

  const passwordCharacters = characterSets.map(randomCharacter);
  while (passwordCharacters.length < length) {
    passwordCharacters.push(randomCharacter(allCharacters));
  }
  for (let index = passwordCharacters.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    [passwordCharacters[index], passwordCharacters[swapIndex]] = [
      passwordCharacters[swapIndex],
      passwordCharacters[index],
    ];
  }
  return passwordCharacters.join('');
}
