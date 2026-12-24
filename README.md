# AI Business Toolkit

One workspace for anyone with a business idea, from the first thought to a running MSME.
It guides you stage by stage (ideation, research, validation, build, protection, launch and growth),
drafts the work an agent can do, and shows how to do the rest yourself.

**Status:** in development. Not launched yet.

## What it does

- **Journey:** seven stages, each ending in a go, pivot or stop decision, with tracks for hardware,
  software, local businesses and existing MSMEs. Every task links to the official page. You always see
  one next step.
- **Evidence log:** record what you learned from customers. It feeds the pitch deck.
- **Startups like yours:** cited stories of Indian companies (including failures) matched to your idea.
- **Founder tools:** startup costs and runway, the co-founder equity split, running the company,
  mergers, and tracking changes on official pages.
- **Do it yourself:** guides for 12 filings, each listing every document up front and labelled "safe to
  do yourself" or "get a professional". Due dates come from your business profile, with reminders.
- **Get paid:** the MSMED Act 45-day invoice clause, a late-payment interest calculator and the steps
  for a delayed-payment claim.
- **Documents on demand:** pitch deck (PowerPoint), one-page plan, and a brief to take to an adviser.
- **Telegram and WhatsApp:** ask for your next step, log findings, or get the deck in chat.
- **Website, posters and site assistant** for businesses that need to be online.
- **REST API and MCP server** so other agents and tools can work with a workspace.
- **Your data:** export it or delete the account at any time.

## Run it

Needs Node 18+ and MongoDB.

```bash
cp .env.example .env        # set MONGODB_URI, JWT_SECRET and GROQ_API_KEY
npm install
npm run build               # builds the React client
npm start                   # http://localhost:5001
```

Without `GROQ_API_KEY` the app still works: rule-based fallbacks fill in where the AI would.

## Tests

```bash
docker run -d -p 27017:27017 --name mongo-test mongo:7
node eval/mock-groq.js 7071 &
# start the server with the variables listed at the top of eval/test-v5.js, then:
node eval/test-v5.js http://localhost:5055
npm run test:rules
```

## Docs

- [Architecture (v5)](docs/ARCHITECTURE-v5.md): journey, documents, chat bots, founder tools, your data
- [Architecture (v4)](docs/ARCHITECTURE-v4.md): workspaces, parallel modules, REST agent, webhooks
- [Chat bot setup](docs/CHAT-BOT.md)
- [Deploying](docs/DEPLOY.md)

## Licence

[AGPL-3.0](LICENSE). If you run a modified version as a service, you must publish your changes.
Contributions need the agreement in [CONTRIBUTING.md](CONTRIBUTING.md).

Legal and money information here is general guidance from official sources, not professional advice.
