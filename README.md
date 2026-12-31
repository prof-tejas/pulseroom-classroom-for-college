# PulseRoom · Live Interactive Classroom Presentation Web App

Full-stack, mobile- and desktop-responsive live classroom presentation, interactive quiz, word-cloud, study library, and note-taking application built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, and **Supabase**.

## Setup & Deployment (Vercel + Supabase Free Tier)

### 1. Create Supabase Project & Schema
1. Create a new project in [Supabase](https://supabase.com/).
2. Open the **SQL Editor** and run [`supabase/schema.sql`](./supabase/schema.sql).
3. In **Authentication -> Providers -> Google**, enable Google Sign-In and configure your Google OAuth Client ID/Secret and callback URL (`https://<your-project-ref>.supabase.co/auth/v1/callback`).
4. In **Authentication -> URL Configuration**, add your local (`http://localhost:3000/auth/callback`) and Vercel (`https://<your-app>.vercel.app/auth/callback`) redirect URLs.

### 2. Environment Variables
Copy `.env.example` to `.env.local` (and add the same variables in Vercel Project Settings):

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
ADMIN_EMAILS=instructor@university.edu
```

### 3. Local Development & Demo Data
```bash
npm install
npm run dev
```

Sign in with an email listed in `ADMIN_EMAILS`, open `/admin`, and click **Load Demo Classroom** to generate the sample **EFW (Electromagnetic Field & Waves)** classroom with all block types, a 3D dipole visualization, weighted word-cloud data, and study library resources.
