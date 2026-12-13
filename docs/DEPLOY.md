# Deploying the backend (free tier, about 15 minutes)

You need: a GitHub account (repo), a MongoDB Atlas account and a Render account. All free.

## 1. Database: MongoDB Atlas
1. atlas.mongodb.com → create a free **M0** cluster (region: Mumbai).
2. Database Access → add a user with a strong password.
3. Network Access → add `0.0.0.0/0` (Render's IPs change; the password protects it).
4. Connect → Drivers → copy the connection string and put the database name in it:
   `mongodb+srv://USER:PASS@cluster0.xxxx.mongodb.net/ai-business-toolkit?retryWrites=true&w=majority`

## 2. Backend: Render
1. render.com → New → **Web Service** → connect the GitHub repo, branch `msd-upgrade` (or `main` after merging).
2. Runtime **Node**, Build command `npm install`, Start command `node server.js`, Instance type **Free**.
3. Environment variables (from `.env.example`): `MONGODB_URI`, `JWT_SECRET` (long random string),
   `GROQ_API_KEY`, `NODE_ENV=production`, optionally `PEXELS_API_KEY`.
4. Deploy. Check `https://<your-app>.onrender.com/api/health` and `/api/metrics`.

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
