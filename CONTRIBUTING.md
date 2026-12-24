# Contributing

Thanks for helping. AI Business Toolkit is open source under the **GNU AGPL-3.0** (see `LICENSE`).

## What the licence means
- You can use, study, change and share the code for free.
- If you run a changed version as a service for other people, you must offer those people your changed source code under the same licence.

## Contributor agreement (short)
By opening a pull request you agree that:
1. The contribution is your own work, or you have the right to submit it.
2. You license it to the project under AGPL-3.0, **and** you give the project maintainer (Sai Vidith) a permanent, free licence to also release it under other terms, including a commercial licence. This lets the project offer a paid hosted version and commercial licences that fund development, while the open-source code stays AGPL.
3. You keep the copyright to your contribution.

## How to work on it
1. `npm install`, copy `.env.example` to `.env`, start MongoDB.
2. `npm run dev` for the server, `npm run dev:client` for the React app.
3. Before a pull request: `npm run test:rules`, and with a running server and the mock LLM, `node eval/test-v4.js http://localhost:5001`.
4. One change per pull request, with a short note on why.
