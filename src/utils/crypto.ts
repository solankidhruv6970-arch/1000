const MECH_WORDS = [
  'Gear',
  'Torque',
  'Piston',
  'Turbine',
  'Flywheel',
  'Pulley',
  'Gasket',
  'Anvil',
  'Spring',
  'Calipers',
  'Cam',
  'Lathe',
  'Boiler',
  'Crank',
  'Valve',
  'Rotor',
  'Shaft',
  'Bearing',
];

const SYMBOLS = ['@', '#', '*', '$', '!'];

export function generateSalt(length = 16): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Salted(salt: string, key: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${key}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256SaltedBase64(salt: string, key: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${key}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hashBuffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function generateSuggestedKeys(count = 10): string[] {
  const suggestions = new Set<string>();
  const bytes = new Uint32Array(count * 3);
  crypto.getRandomValues(bytes);
  let i = 0;
  while (suggestions.size < count && i < bytes.length - 2) {
    const word = MECH_WORDS[bytes[i] % MECH_WORDS.length];
    const sym = SYMBOLS[bytes[i + 1] % SYMBOLS.length];
    const num = 100000 + (bytes[i + 2] % 900000);
    suggestions.add(`${word}${sym}${num}`);
    i += 3;
  }
  return Array.from(suggestions);
}
