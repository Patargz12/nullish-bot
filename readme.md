Folder structure

nullish-bot/
├── api/
│   └── webhook.ts        # Vercel entry — Telegram calls this
├── src/
│   ├── bot.ts            # Telegraf bot + all handlers
│   ├── gemini.ts         # Gemini punchline service
│   ├── prompt.ts         # Punchline prompt template
│   └── store.ts          # Upstash Redis helpers
├── scripts/
│   ├── test-gemini.ts    # local test for Prompt 1
│   └── set-webhook.ts    # one-time webhook registration
├── .env
├── tsconfig.json
└── package.json