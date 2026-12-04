# Credential Desk

Credential Desk is a certificate records workspace for academic offices. Staff can manage student profiles, issue and search certificates, and organize records by category. The application stores its records in MongoDB.

## Features

- Dashboard with certificate, student, category, and pending review totals
- Student directory with registration, program, batch, and contact details
- Certificate issuing with status, remarks, and a scanned PDF or image attachment
- Certificate search by number, student, or category, with status filtering
- Certificate categories
- MongoDB-backed admin and staff accounts
- Hashed passwords, revocable database sessions, and login attempt limits
- Role-based API authorization

## Requirements

- Node.js 20.9 or later
- npm
- A MongoDB database, such as MongoDB Atlas

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure MongoDB and the session secret

Copy `.env.example` to `.env.local`.

PowerShell:

```powershell
Copy-Item .env.example .env.local
```

macOS or Linux:

```bash
cp .env.example .env.local
```

Edit `.env.local` and set:

- `MONGODB_URI` to your MongoDB connection string. In Atlas, create a database user, allow network access from your development machine, and use the connection string from Atlas.
- `MONGODB_DB` to the database name you want. It defaults to `certinepal`.
- `SESSION_SECRET` to a random value of at least 32 characters. Generate one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.

Keep `.env.local` private. It contains database credentials and is excluded from Git. Do not put administrator usernames or passwords in environment variables.

### 3. Create an administrator account

Run this from an interactive terminal:

```bash
npm run admin:create
```

The command asks for a username and role. Choose `admin` for the first account. It then prompts for a password without showing the characters you type. Use a unique password between 12 and 256 characters and confirm it. The account is saved to MongoDB; its password is stored as a salted scrypt hash.

To add another administrator or staff account, run the same command again and choose the appropriate role. There is no default or demo login.

### 4. Start Credential Desk

```bash
npm run dev
```

Open <http://localhost:3000> and sign in with the account you created.

## Roles and security

| Role | Access |
| --- | --- |
| Admin | View and add records, manage categories, and delete records |
| Staff | View records and add students and certificates |

The API checks permissions on the server; hiding controls in the interface is not the security boundary. Login attempts are limited to 5 failures per username and 20 per IP in a 15-minute window. Sessions are random tokens stored as hashes in MongoDB, expire after eight hours, and are revoked when the user signs out.

## Data and attachments

The application uses these MongoDB collections:

- `students`
- `categories`
- `certificates`
- `admins`
- `sessions`
- `login_attempts`

Unique indexes protect student registration numbers, category codes, certificate numbers, and usernames. PDF, JPG, PNG, and WebP attachments are validated and limited to 5 MB per certificate.

## Available commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run admin:create` | Add an admin or staff account to MongoDB |

## Production deployment

Set `MONGODB_URI`, `MONGODB_DB` if needed, and `SESSION_SECRET` in the hosting provider's environment settings. Use HTTPS and restrict MongoDB network access to trusted hosts. Run `npm run admin:create` against the production database from a secure interactive terminal to create the first production administrator. Back up MongoDB according to your institution's retention policy.

The app provides basic admin/staff roles and login throttling. It does not include multi-factor authentication, password reset, or a full audit log. Add an identity provider and institutional audit controls if your deployment requires them.
