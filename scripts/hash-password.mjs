import bcrypt from 'bcryptjs';
import readline from 'node:readline';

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
  const hash = await bcrypt.hash(trimmed, 10);
  console.log('\nBcrypt hash (paste into your Cloudflare secret / .dev.vars):');
  console.log(hash);
});
