import { webcrypto } from 'node:crypto';
import readline from 'node:readline';

const ITERATIONS = 100_000;
const HASH_BITS = 256;

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  webcrypto.getRandomValues(salt);

  const keyMaterial = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derived = await webcrypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS
  );

  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(derived))}`;
}

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.question('Enter password to hash (will not be saved): ', async (answer) => {
  rl.close();
  const trimmed = answer.trim();
  if (!trimmed) {
    console.error('Password cannot be empty.');
    process.exit(1);
  }
  const derived = await hashPassword(trimmed);
  console.log('\nPBKDF2-SHA256 hash (set via `npx wrangler secret put ...` or `.dev.vars`):');
  console.log(derived);
});
