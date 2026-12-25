<div align="center">

# HydroCore Backend

**REST API for the HydroCore hydropower project manager**

Accounts, roles, project records and file storage behind the [HydroCore web app](https://github.com/Pujangithub12/HydroCore-frontend).

![Node.js](https://img.shields.io/badge/Node.js-20.12%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Storage-3ECF8E?logo=supabase&logoColor=white)

</div>

---

This repository holds the **backend** of HydroCore. It is an Express server that signs users in with JSON Web Tokens and stores records and uploaded files in **[Supabase](https://supabase.com)** (Postgres and Storage). Without Supabase settings it falls back to local files, so it also runs on a computer with no setup at all.

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Connecting Supabase](#connecting-supabase)
- [Scripts](#scripts)
- [API reference](#api-reference)
- [Data storage](#data-storage)
- [Users and roles](#users-and-roles)
- [Project structure](#project-structure)

## Features

- **Authentication**: sign up and sign in with email and password (hashed with bcrypt); sessions are JWTs valid for 7 days
- **Roles**: Super Admin, Manager, Finance and User. The first account becomes the Super Admin, and there is always at least one
- **Generic records API**: create, read, update and delete for every HydroCore module through one set of routes, with simple field filters
- **File storage**: uploads served inline or as a download, kept in a private Supabase Storage bucket
- **Document access control**: the owner of a legal or design document decides who else can view or download it and its files
- **Two storage modes**: Supabase for deployment, or a local JSON file with no setup. Every change is saved as one transaction, and older data is migrated automatically
- **Import**: one command copies local data and files into Supabase

## Tech stack

- **[Node.js](https://nodejs.org)** with **[Express 5](https://expressjs.com)**
- **[Supabase](https://supabase.com)**: Postgres through **[node-postgres](https://node-postgres.com)**, and Storage through **[supabase-js](https://github.com/supabase/supabase-js)**
- **TypeScript**, run directly with **[tsx](https://tsx.is)** (no build step)
- **[jsonwebtoken](https://github.com/auth0/node-jsonwebtoken)** for sessions and **[bcryptjs](https://github.com/dcodeIO/bcrypt.js)** for password hashing
- **[cors](https://github.com/expressjs/cors)** to allow requests from the web app

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 20.12 or later
- A [Supabase](https://supabase.com) project (optional on your own computer)

### Install and run

```bash
git clone https://github.com/Pujangithub12/HydroCore-backend.git
cd HydroCore-backend
npm install
cp .env.example .env   # then fill in your settings
npm run dev
```

The API starts on <http://localhost:5000>. Then start the [frontend](https://github.com/Pujangithub12/HydroCore-frontend), open <http://localhost:5173> and create an account. The first account becomes the Super Admin.


### Deploy on Render

Create a **Web Service** from this repository with:

| Setting | Value |
|---|---|
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Environment | `JWT_SECRET`, `CORS_ORIGIN` (the frontend's address), `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` |

Use Supabase on Render: Render's own file system is wiped on every deploy and restart, so local-file mode would lose data there. Check <https://your-service.onrender.com/api/health>; it should show `"storage":"supabase"`.

## Configuration

Settings are read from environment variables. On your own computer, put them in a `.env` file (start from [`.env.example`](.env.example); `.env` is git-ignored). On a host such as Render, set them in its environment settings.

| Variable | Description | Default |
|---|---|---|
| `PORT` | Port the API listens on | `5000` |
| `CORS_ORIGIN` | Address of the web app allowed to call the API; several may be given, separated by commas | `http://localhost:5173` |
| `JWT_SECRET` | Secret used to sign session tokens. **Change it in production** | `dev-secret-change-me` |
| `DATABASE_URL` | Supabase Postgres connection string. **When set, data is stored in Supabase** | _(local files)_ |
| `SUPABASE_URL` | Supabase project URL, e.g. `https://abcd.supabase.co` | Required with `DATABASE_URL` |
| `SUPABASE_SECRET_KEY` | Supabase secret key (or the older `service_role` key, also accepted as `SUPABASE_SERVICE_ROLE_KEY`) | Required with `DATABASE_URL` |
| `SUPABASE_BUCKET` | Storage bucket for uploads, created automatically | `hydrocore-files` |
| `DATA_DIR` | Folder for local-file mode | `./data` |

## Connecting Supabase

1. **Create a project** at [supabase.com](https://supabase.com) and note the database password you choose.
2. **Database address**: click **Connect** at the top of the project, choose **Session pooler**, and copy the connection string. Replace `[YOUR-PASSWORD]` with your database password. This is `DATABASE_URL`. Use the *pooler* string: the *direct* one does not work from Render.
3. **Project URL and key**: in **Project Settings → API Keys** (and **Data API** for the URL), copy the project URL (`SUPABASE_URL`) and a **secret** key (`SUPABASE_SECRET_KEY`). Never put the secret key in the frontend.
4. **Set them** in `.env` on your computer, or in **Environment** on Render, then start the server.

On first start the server creates the table `hydrocore_records` and the private bucket `hydrocore-files` by itself; there is nothing to create by hand. The table has row level security turned on with no policies, so it cannot be read through Supabase's public API, only by this server.

**Moving existing data**: with the Supabase settings in `.env`, run `npm run import` once. It copies every record and uploaded file from `data/` into Supabase.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it when a source file changes |
| `npm run build` | Type-checks the code (the server runs TypeScript directly, so nothing is compiled) |
| `npm start` | Starts the server |
| `npm run import` | Copies the local `data/` folder (records and files) into Supabase |

## API reference

Every route is under `/api`. Apart from sign-up and sign-in, each request needs the header `Authorization: Bearer <token>`.

### Authentication and users

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/auth/signup` | Create an account; returns a token and the user |
| `POST` | `/api/auth/login` | Sign in; returns a token and the user |
| `GET` | `/api/auth/me` | The signed-in user |
| `GET` | `/api/auth/users` | All users |
| `PUT` | `/api/auth/users/:id/role` | Change a user's role (Super Admin only) |
| `DELETE` | `/api/auth/users/:id` | Delete a user (Super Admin only) |

### Records

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/records/:collection` | List records; query parameters filter by field, e.g. `?projectId=…` |
| `GET` | `/api/records/:collection/:id` | One record |
| `POST` | `/api/records/:collection` | Create a record |
| `PUT` | `/api/records/:collection/:id` | Update a record |
| `DELETE` | `/api/records/:collection/:id` | Delete a record |

The server sets `id`, `createdAt`, `updatedAt` and `createdBy` itself and ignores those fields in a request.

**Collections**

| Collection | Holds |
|---|---|
| `projects` | Hydropower projects |
| `licenses` | Licences and PPAs |
| `forestDocs`, `forestMovements` | Forest documents and their movement log |
| `contractors` | Contractors and contracts |
| `bills`, `runningBills`, `payments` | Bills, running bills (IPCs) and payments |
| `tasks` | Work Progress (Gantt) tasks and milestones |
| `documents` | Legal and design documents, with access control |
| `inventory`, `materials` | Daily material stock sheets and the shared material list |
| `worksProgress` | Construction BOQ progress sheets |
| `manpower`, `equipment` | Daily manpower and equipment logs |

### Files

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/files` | Upload a file: the raw bytes as the body, the name in the `X-Filename` header |
| `GET` | `/api/files?ids=a,b` | Details of the given files |
| `GET` | `/api/files/:id` | Open a file; add `?download=1` to download it |
| `DELETE` | `/api/files/:id` | Delete a file |

File links may pass the token as `?token=…` instead of the header, so they can be opened in a new browser tab.

## Data storage

**Supabase** (when `DATABASE_URL` is set):

- Records: table `hydrocore_records`, one row per record, with columns `collection`, `id` and `data` (the record as JSON)
- Uploaded files: private Storage bucket `hydrocore-files`
- Backups: use Supabase's own database backups, or download the bucket

**Local files** (otherwise), in `DATA_DIR`, by default `./data`, which is git-ignored:

```
data/
├── db.json      All records, one list per collection
└── uploads/     Uploaded files
```

In both modes every change, including a delete together with everything that depends on it, is saved as one unit: all of it or nothing. The server keeps a copy of the records in memory for speed, so run **one** instance of it.

Uploads may be up to 100 MB, but Supabase's free plan limits each file to 50 MB.

## Users and roles

| Role | Access |
|---|---|
| **Super Admin** | Full control, including users and roles |
| **Manager** | Runs projects and can see the user list |
| **Finance** | Handles bills and payments |
| **User** | Day-to-day access to project records |

Only a Super Admin can change roles or delete users, and the last Super Admin cannot be removed.

## Project structure

```
src/
├── index.ts                 Server setup: settings, CORS, routes, error handling
├── db.ts                    Records in memory: collections, read/write, cascading deletes, migrations
├── store.ts                 Saving data: Supabase (Postgres + Storage) or local files
├── import.ts                Copies local data into Supabase (npm run import)
├── access.ts                Who may view, download or change a document and its files
├── middleware/
│   └── requireAuth.ts       Checks the session token
└── routes/
    ├── auth.ts              Sign-up, sign-in, users and roles
    ├── records.ts           Generic records API
    └── files.ts             Uploads and downloads
```

## Related repositories

- **[HydroCore-frontend](https://github.com/Pujangithub12/HydroCore-frontend)**: the React web app
