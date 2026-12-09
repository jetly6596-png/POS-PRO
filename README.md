# POS Pro Admin

Web dashboard for the POS Pro desktop app. It uses the same Supabase project and logins.
Only active shop administrators can use it. No database changes are needed.

## Deploy on Vercel

You need Node.js 22 or newer for the command line option.

**Option A: command line**
1. Unzip, then open a terminal in the `pos-admin` folder.
2. Run `npx vercel` and follow the sign-in and setup questions (keep the defaults).
3. Run `npx vercel --prod`.

**Option B: GitHub**
1. Put the contents of this folder in a new GitHub repository.
2. In Vercel: Add New > Project > import it. Framework: Vite. Click Deploy.

## After deploying
In Supabase, open Authentication > URL Configuration and add your Vercel address
to Redirect URLs (and set it as Site URL). "Forgot password" needs this.

## Settings
The Supabase URL and publishable key are built in (see `src/lib.js`). To use another
project, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` in Vercel.
Never add a `service_role` or secret key.

## Good to know
- Inventory counts are not stored in the database. Download the CSV before applying.
- A missing, blocked, or expired shop licence locks Overview, Reports, Products,
  Inventory count, and Staff. Settings and sign out remain available. The
  dashboard rechecks the licence every minute and after selecting **Check
  subscription**.
- New sales are blocked in the desktop app when the shop licence is not active.
- Product pictures are managed in the desktop app.

## Run locally
    npm install
    npm run dev
