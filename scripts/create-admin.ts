import { eq } from "drizzle-orm";
import { getDb } from "../src/server/db";
import { user } from "../src/server/db/schema";
import { createStaffAccountWithSupabase } from "../src/server/lib/supabase/auth-bridge";

async function main() {
  const email = process.argv[2] || process.env.ADMIN_SEED_EMAIL;
  const password = process.argv[3] || process.env.ADMIN_SEED_PASSWORD;
  const name = process.argv[4] || process.env.ADMIN_SEED_NAME || "Quill Admin";
  const rawRole = process.argv[5] || "admin";
  if (rawRole !== "admin" && rawRole !== "editor") {
    console.error('Role must be "admin" or "editor".');
    process.exit(1);
  }
  const role: "admin" | "editor" = rawRole;

  if (!email || !password) {
    console.error(
      "Usage: npx dotenv -e .env.local -- npx tsx scripts/create-admin.ts <email> <password> [name] [admin|editor]"
    );
    process.exit(1);
  }

  const db = getDb();
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(user)
      .set({ role, emailVerified: true })
      .where(eq(user.id, existing[0].id));
    console.log(`Updated role for existing user ${email} to ${role}`);
    return;
  }

  await createStaffAccountWithSupabase({
    email,
    password,
    name,
    role,
  });

  console.log(`Created ${role} user: ${email}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Failed to create staff user:", err);
    process.exit(1);
  });
