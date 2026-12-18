// Creates the first Admin (auth-and-roles.md sections 3 and 7). Usage:
//   pnpm admin:create                         prompts for the email and the password (not shown while typed)
//   pnpm admin:create --email <address>       reads the password from standard input (for scripts)
// Refuses a weak password, an email in use, and a second Admin unless --additional is given. No default password.
import { createInterface } from "node:readline";
import { hashPassword, passwordProblem } from "@workspace/api-server";
import { email as emailSchema } from "@workspace/api-zod";
import { closeDb, getDb, loadRootEnv, runMigrations, schema } from "@workspace/db";
import { and, eq } from "drizzle-orm";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

// One answer from the terminal; a hidden answer is not echoed.
function ask(question: string, hidden: boolean): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const raw = rl as unknown as { _writeToOutput: (s: string) => void };
    const write = raw._writeToOutput.bind(rl);
    let asked = false;
    raw._writeToOutput = (s: string) => {
      if (!hidden || !asked) write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    asked = true;
  });
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
}

const PROBLEMS: Record<string, string> = {
  too_short: "the password must be at least 12 characters",
  too_long: "the password must be at most 128 characters",
  same_as_email: "the password must not be the email address",
  too_common: "the password is on the list of common passwords",
};

async function main(): Promise<number> {
  loadRootEnv();
  const interactive = process.stdin.isTTY === true;
  const given = arg("email");
  if (!given && !interactive) {
    console.log("FAIL | admin:create | without a terminal, pass --email and the password on standard input");
    return 1;
  }
  const rawEmail = given ?? (await ask("Email: ", false));
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    console.log("FAIL | admin:create | not a valid email address");
    return 1;
  }
  const email = parsed.data;
  let password: string;
  if (interactive) {
    password = await ask("Password (12 to 128 characters, not shown): ", true);
    if ((await ask("Password again: ", true)) !== password) {
      console.log("FAIL | admin:create | the passwords do not match");
      return 1;
    }
  } else password = await readStdin();
  const problem = passwordProblem(password, email);
  if (problem) {
    console.log(`FAIL | admin:create | ${PROBLEMS[problem]}`);
    return 1;
  }

  if (!process.argv.includes("--skip-migrations")) await runMigrations();
  const db = getDb();
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (taken) {
    console.log("FAIL | admin:create | a user with this email exists");
    return 1;
  }
  const admins = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.role, "admin"), eq(schema.users.status, "active")));
  if (admins.length && !process.argv.includes("--additional")) {
    console.log("FAIL | admin:create | an active Admin exists; invite further users from the admin, or pass --additional");
    return 1;
  }
  const hash = await hashPassword(password);
  const name = arg("name")?.trim() || email.split("@")[0]!;
  await db.transaction(async (tx) => {
    const [user] = await tx.insert(schema.users).values({ email, name, role: "admin", status: "active", passwordHash: hash, passwordChangedAt: new Date() }).returning({ id: schema.users.id });
    await tx.insert(schema.auditLog).values({ userId: null, action: "create", entityType: "user", entityId: user!.id, details: { via: "admin:create", role: "admin" } });
  });
  console.log(`PASS | admin:create | Admin ${email} created`);
  return 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`FAIL | admin:create | ${(e as Error).message}`);
    await closeDb();
    process.exit(1);
  });
