// On the server: `docker exec tawsela-api node dist/core/db/create-account-cli.js --role admin --phone 01xxxxxxxxx --first <name>`
// (`--role admin|partner|driver|customer`; a customer also needs `--email <email>`, a partner `--store <id>` of an existing store). Prints the generated password once; it is not stored anywhere else.
import { createAccount, parseAccountArgs } from './create-account.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must be set');
try {
  const input = parseAccountArgs(process.argv.slice(2));
  const { id, password } = await createAccount(url, input);
  console.log(`Made ${input.role} #${id} (${input.phone}). Password, shown once: ${password}`);
} catch (err) {
  console.error((err as Error).message);
  process.exitCode = 1;
}
