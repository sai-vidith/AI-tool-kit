# Deploying (free tier, no card, about 15 minutes)

You need: a GitHub account (repo), a MongoDB Atlas account and a Render account. All free.

## 1. Database: MongoDB Atlas
1. atlas.mongodb.com → create a free **M0** cluster (region: Mumbai).
2. Database Access → add a user with a strong password.
3. Network Access → add `0.0.0.0/0` (Render's IPs change; the password protects it).
4. Connect → Drivers → copy the connection string and put the database name in it:
   `mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/ai-business-toolkit?retryWrites=true&w=majority`

## 2. App (API + React dashboard): Render
**Easiest: Blueprint.** render.com → sign in with GitHub → New → **Blueprint** → pick this repo. `render.yaml` sets
everything (free plan, branch `msd-upgrade`, build `npm install && npm run build`, start `node server.js`, health check,
a generated `JWT_SECRET`). It asks you for three values:
- `MONGODB_URI`: the Atlas string from step 1
- `GROQ_API_KEY`: your Groq key
- `UNSPLASH_ACCESS_KEY` (optional): unsplash.com/developers → New Application → Access Key (Pexels has paused new keys)

Manual alternative: New → **Web Service**, same build/start commands, Instance type **Free**, and the same variables plus
`NODE_ENV=production`, `GROQ_MODEL=qwen/qwen3.8-27b`, `JWT_SECRET` (long random string).

Then open `https://<your-app>.onrender.com` (landing page and dashboard), `/api/health` and `/api/metrics`.

## 3. Show a generated website
```
POST /api/auth/register            {name, email, password}            -> token
POST /api/agents/website-generator/generate   {prompt, businessContext} -> websiteId
GET  /api/agents/website-generator/status/<websiteId>   (poll until workflowStatus = completed)
POST /api/websites/<websiteId>/publish
open https://<your-app>.onrender.com/site/<websiteId>
```
`eval/demo.http` has these as ready-made requests (VS Code REST Client or Postman).

## Known limits on the free tier (say these if asked)
- Render free instances sleep after ~15 min idle; the first request takes ~30-50 s to wake.
- Render's disk is temporary: uploaded photos in `/uploads` disappear on redeploy. Production fix: store uploads in object storage (S3 / Cloudinary / GCS).
- One Node process runs all four agents. That's fine for a demo; see docs/ARCHITECTURE.md for how it would scale.
