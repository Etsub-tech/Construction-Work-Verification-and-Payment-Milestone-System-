# Abro Construction – Frontend

React (JavaScript) + Vite. No TypeScript.

## Run
    npm install
    npm run dev

Open http://localhost:5173 and log in with any email and an 8+ character password:
- email containing `head` → Head engineer
- email containing `consultant` → Consultant
- email containing `client` → Client
- any other email → Supervisor

Put a construction photo at `public/site.jpg` to show the site image (a grey gradient shows without it).

## Folder guide
- `src/pages` – one file per screen
- `src/components` – Layout (sidebar + top bar) and small shared pieces
- `src/context/AuthContext.jsx` – who is logged in
- `src/data/mockData.js` – fake data for now
- `src/services/api.js` – ALL data access. Set `USE_MOCK = false` when the Node.js API is ready.
