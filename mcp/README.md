# MCP server

Use the AI Business Toolkit from Claude Desktop, Claude Code or any other MCP client. The server is a
thin client of the toolkit's REST API, so ownership checks, rate limits, AI budgets and rejected ideas
all apply exactly as they do in the web app.

## Tools

| Tool | What it does |
|---|---|
| `analyze_idea` | Queue an idea and wait for the review: verdict, names, recommendations, risks, questions, what would be built |
| `answer_idea_questions` | Answer the review's questions; the idea is reviewed again |
| `build_from_idea` | Build an analysed idea (only the parts its verdict needs; marketing, campaigns and assistant can be switched) |
| `list_ideas`, `list_sites` | What the owner has |
| `site_status` | Build progress, skipped stages, audit scores, marketing summary |
| `publish_site` | Publish and return the public URL |
| `update_site_facts` | Hours, phone, address, delivery, menu and prices, FAQs: what the site's assistant answers from |
| `create_campaign` | Campaign copy for every channel from the owner's real offer; optionally show it as a site banner |
| `ask_site_assistant` | Ask a published site's assistant, as a visitor would |
| `site_insights` | Today's questions by source (rules, memory, AI), unanswered questions, learned answers, enquiries |
| `get_metrics` | Queues, LLM calls, timings |

## Set up

```powershell
cd mcp
npm install
```

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "ai-business-toolkit": {
      "command": "node",
      "args": ["C:/path/to/AI-tool-kit/mcp/server.js"],
      "env": {
        "TOOLKIT_URL": "https://ai-business-toolkit.onrender.com",
        "TOOLKIT_EMAIL": "you@example.com",
        "TOOLKIT_PASSWORD": "your password"
      }
    }
  }
}
```

`TOOLKIT_TOKEN` (a JWT from `/api/auth/login`) can be used instead of the email and password.
The server speaks MCP over stdio; its own logs go to stderr.

Example prompt in Claude Desktop: *"Review this idea: a tiffin service for students near JNTU, Hyderabad.
Pick the best name, build it, set lunch hours 12 to 3, and tell me what visitors asked today."*
