<div align="center">

# HydroCore Backend

**REST API for the HydroCore hydropower project manager**

Accounts, roles, project records and file storage behind the [HydroCore web app](https://github.com/Pujangithub12/HydroCore-frontend).

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)

</div>

---

This repository holds the **backend** of HydroCore. It is a small Express server that signs users in with JSON Web Tokens, stores every record in a JSON file on disk and keeps uploaded files next to it. It needs no separate database server.

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [API reference](#api-reference)
- [Data storage](#data-storage)
- [Users and roles](#users-and-roles)
- [Project structure](#project-structure)

## Features

- **Authentication**: sign up and sign in with email and password (hashed with bcrypt); sessions are JWTs valid for 7 days
- **Roles**: Super Admin, Manager, Finance and User. The first account becomes the Super Admin, and there is always at least one
- **Generic records API**: create, read, update and delete for every HydroCore module through one set of routes, with simple field filters
- **File storage**: uploads of up to 100 MB, served inline or as a download
- **Document access control**: the owner of a legal or design document decides who else can view or download it and its files
- **Zero setup storage**: data lives in a single JSON file, written atomically, with automatic migration of older data

## Tech stack

- **[Node.js](https://nodejs.org)** with **[Express 4](https://expressjs.com)**
- **TypeScript**, run directly with **[tsx](https://tsx.is)** (no build step)
- **[jsonwebtoken](https://github.com/auth0/node-jsonwebtoken)** for sessions and **[bcryptjs](https://github.com/dcodeIO/bcrypt.js)** for password hashing
- **[cors](https://github.com/expressjs/cors)** to allow requests from the web app

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) 20 or later

### Install and run

```bash
git clone https://github.com/Pujangithub12/HydroCore-backend.git
cd HydroCore-backend
npm install
npm run dev
```

The API starts on <http://localhost:5000>. Then start the [frontend](https://github.com/Pujangithub12/HydroCore-frontend), open <http://localhost:5173> and create an account. The first account becomes the Super Admin.

### Production

```bash
JWT_SECRET="a-long-random-string" CORS_ORIGIN="https://hydrocore.example.com" npm start
```

Always set your own `JWT_SECRET` in production, and back up the data folder regularly.

### Deploy on Render

Create a **Web Service** from this repository with:

| Setting | Value |
|---|---|
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Environment | `JWT_SECRET`, `CORS_ORIGIN` (the frontend's address), `DATA_DIR` (see below) |

Render's normal file system is wiped on every deploy and restart. Add a **persistent disk**, for example mounted at `/var/data`, and set `DATA_DIR=/var/data`, so accounts, records and uploads are kept.

## Configuration

Settings are read from environment variables. The server does not load a `.env` file by itself, so set them in your shell, service manager or hosting platform.

| Variable | Description | Default |
|---|---|---|
| `PORT` | Port the API listens on | `5000` |
| `CORS_ORIGIN` | Address of the web app allowed to call the API | `http://localhost:5173` |
| `JWT_SECRET` | Secret used to sign session tokens. **Change it in production** | `dev-secret-change-me` |
| `DATA_DIR` | Folder for the database file and uploads | `./data` |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the server and restarts it when a source file changes |
| `npm run build` | Type-checks the code (the server runs TypeScript directly, so nothing is compiled) |
| `npm start` | Starts the server |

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

Everything is kept in `DATA_DIR` (by default `./data`, which is git-ignored):

```
data/
├── db.json      All records, one list per collection
└── uploads/     Uploaded files
```

Each change is written to a temporary file first and then renamed over `db.json`, so a crash cannot leave a half-written database. To back up HydroCore, copy this folder; to move it, copy the folder and point `DATA_DIR` at it.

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
├── index.ts                 Server setup: CORS, JSON body parsing, routes
├── db.ts                    JSON-file database: collections, read/write, migrations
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
