# LGND Lead Review

An owner-only review dashboard for leads produced by my Lead Gen agent. Live demo: https://lgnd-lead-review.amplify.app

## Two modes

- **Public demo at `/`**: shows made-up sample data from `src/sample-leads.json`. No login, no backend calls.
- **Owner sign-in at `/owner`**: email and password sign-in for the owner. Sign-up is disabled, so nobody else can create an account. After sign-in the owner can import leads and review them.

## Architecture

- **Hosting and backend**: a new AWS Amplify app (Gen 3, `aws amplifygen3`), region us-east-1.
- **Frontend**: React, TypeScript and Vite. The owner code is loaded lazily, so the public demo does not download it.
- **Auth**: Better Auth with `disableSignUp` turned on.
- **Database**: Aurora PostgreSQL with row-level security. Each row has an owner, and policies let a signed-in user read and write only their own rows.
- **Import**: runs in the browser. The file is parsed on the client and sent to the database in chunks of 500 rows.

## How it was built

Built with Kiro and the AWS Agent Toolkit Amplify skill, which guided the Gen 3 setup, auth, database migrations and deploys.

## Import format

CSV with a header row, or a JSON array of objects. Columns:

`lead_id, name, area, niche, gap, whatsapp_draft, whatsapp_number, run_tag`

`lead_id` and `name` are required on every row. Maximum file size is 5 MB. Sample (made-up data):

```csv
lead_id,name,area,niche,gap,whatsapp_draft,whatsapp_number,run_tag
demo-001,Example Salon,Ikeja,Hair salon,No online booking,"Hi, I noticed you have no booking page...",+2340000000000,demo-run
```

An empty cell on an update keeps the stored value.

## Limits

- Single-owner tool: there is no multi-user sharing or roles.
- The public demo shows sample data only.
- Import happens in the browser, so files are capped at 5 MB.
- No automated messaging. Drafts are for review only.
- Prototype: limited test coverage, built for a hackathon.

## Development

```
npm install
npm run dev
```

The owner backend needs an Amplify environment and is not required to run the public demo.

## Licence

MIT. See [LICENSE](LICENSE).
