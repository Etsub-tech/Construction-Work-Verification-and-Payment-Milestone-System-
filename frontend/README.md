# Abro Construction – Frontend

React (JavaScript) + Vite. No TypeScript.

## Run
    npm install
    npm run dev

Open http://localhost:5173 and log in with a real account (start the backend first; see ../backend/README.md).

Put a construction photo at `public/site.jpg` to show the site image (a grey gradient shows without it).

## Folder guide
- `src/pages` – one file per screen
- `src/components` – Layout (sidebar + top bar) and small shared pieces
- `src/context/AuthContext.jsx` – who is logged in
- `src/data/mockData.js` – fake data for now
- `src/services/api.js` – ALL data access. Login, accounts, client payments and the activity log use the real API; other pages still use mock data until their API exists.
