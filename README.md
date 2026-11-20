# Free Fire MAX – Squad Earnings Manager

A production-ready, administrator-only esports financial management web application built with **React, Vite, TypeScript, Tailwind CSS, Recharts, Lucide React, Day.js, Sonner, and Supabase PostgreSQL**, ready for zero-maintenance deployment on **Vercel**.

---

## Key Features & Financial Guarantees

- **Strict Integer-Paise Accounting**: All monetary values are stored in PostgreSQL `BIGINT` (`amount_paise`, `share_paise`) and parsed using exact string-to-integer math—zero floating-point arithmetic.
- **Deterministic Equal Dividend Split**: Every earning is atomically split across currently active players sorted by `(created_at ASC, id ASC)`. Remainder paise are distributed deterministically (`+₹0.01` to the first `amount_paise % N` players), guaranteeing `SUM(share_paise) === amount_paise` (e.g., `₹1,000.00 / 3 = ₹333.34 + ₹333.33 + ₹333.33`).
- **Immutable Historical Roster Snapshots**: Adding, editing, or deactivating players never alters historical allocations or deletes past payment records.
- **Asia/Kolkata (IST) Daily Operating Window**: Standard sessions run **12:00 PM – 12:00 AM IST**. Entries outside this window are flagged as outside-session and require administrator confirmation while preserving their exact timestamp.
- **Full, Partial & Audited Payment Adjustments**: Prevents overpayment at both UI and database levels (`FOR UPDATE` row locking in PostgreSQL RPCs) and supports audited payment adjustments and paid-earning reversals.
- **Idempotency & Audit Trail**: Every earning and payment mutation carries a unique `idempotency_key` to prevent duplicate submissions, and all changes are logged in `audit_logs`.
- **8 Complete Application Pages**: Dashboard (with Daily Session prev/next-day navigator and Recharts analytics), Add Earnings (with live split preview), Earnings History, Players, Dividends, Statistics, Reports (CSV, XLSX, PDF), and Settings (password update, operating window config, full JSON backup, audit log viewer).

---

## 1. Supabase Setup

1. Create a new project in [Supabase](https://supabase.com/).
2. Open the **SQL Editor** in your Supabase Dashboard and execute the migration files **in order**:
   1. `supabase/migrations/001_schema_and_indexes.sql`
   2. `supabase/migrations/002_rls_policies.sql`
   3. `supabase/migrations/003_rpc_functions.sql`
3. **Disable Public Registration**:
   - Go to **Authentication → Providers → Email** and turn **Allow new users to sign up** OFF (or disable sign-ups under Auth Settings).
4. **Create the Administrator Account**:
   - Go to **Authentication → Users → Add User** and create your administrator email & strong password.
   - Copy the newly created user's **UUID**.
5. **Authorize the Administrator in `admin_users`**:
   - Run the SQL snippet from `supabase/seed.sql` in the SQL Editor with your admin's real UUID and email:
     ```sql
     INSERT INTO public.admin_users (user_id, email)
     VALUES ('<YOUR-ADMIN-USER-UUID>', '<YOUR-ADMIN-EMAIL>')
     ON CONFLICT (user_id) DO NOTHING;
     ```
6. Copy your **Project URL** and **anon public key** from **Project Settings → API**.
   > **Security Note**: Never expose your `service_role` key in the frontend or Vercel environment variables. Row Level Security (`002_rls_policies.sql`) restricts all reads and RPC calls strictly to users listed in `public.admin_users`.

---

## 2. Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env.local
# Edit .env.local with your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY

# 3. Start development server
npm run dev
```

---

## 3. Vercel Deployment (via GitHub)

1. Push this repository to a GitHub repository.
2. Go to [Vercel](https://vercel.com/) → **Add New Project** → import your GitHub repository.
3. Verify the build settings (auto-detected by Vite):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. Add **Environment Variables** in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. Click **Deploy**. `vercel.json` is pre-configured for SPA client-side routing.

---

## 4. Database Backup Strategy

- Enable automated daily backups in Supabase Dashboard (**Database → Backups**).
- Use the **Settings → Download Complete JSON Backup** button inside the app for periodic offline snapshots of all tables (`players`, `earnings`, `earning_allocations`, `payments`, and `audit_logs`).
