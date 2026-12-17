// Creates an admin account, or resets the password of an existing one (e.g. a forgotten password).
// Usage: npm run create-admin -- someone@example.com "a long password" "Their Name"
import { users, sessions } from '../server/db.js';
import { hashPassword, passwordProblem } from '../server/auth.js';

const [email, password, name = ''] = process.argv.slice(2);
if (!email || !password) { console.error('Usage: npm run create-admin -- <email> <password> [name]'); process.exit(1); }
const p = passwordProblem(password);
if (p) { console.error(p); process.exit(1); }
const existing = users.byEmail(email.toLowerCase());
if (existing) { users.setPassword(existing.id, await hashPassword(password)); sessions.removeForUser(existing.id); console.log(`Password reset for ${email}`); }
else { users.create(email.toLowerCase(), name, await hashPassword(password)); console.log(`Admin created: ${email}`); }
process.exit(0);
