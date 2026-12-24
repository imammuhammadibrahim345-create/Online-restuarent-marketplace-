# Online Restaurant Marketplace

Responsive black-and-gold marketplace starter for a Kano-first launch, designed to expand nationwide.

## Included
- React + Vite responsive frontend with six role dashboards: customer, restaurant, delivery, supplier, inventory, administrator.
- Express API with JWT authentication, bcrypt password hashing, role-based authorization, input validation, rate limiting, helmet and CORS.
- PostgreSQL schema and seed data.
- Order lifecycle, menu/product browsing, inventory and supplier request endpoints.
- Paystack integration scaffold with server-side transaction initialization and webhook signature verification.
- Environment templates and setup instructions.

## Requirements
- Node.js 20+
- PostgreSQL 14+
- Paystack test keys (optional until payments are tested)

## Quick start

### 1. Database
Create a PostgreSQL database:
```sql
CREATE DATABASE online_restaurant;
```
Run:
```bash
psql -d online_restaurant -f database/schema.sql
```

### 2. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Edit `.env` and set a long random `JWT_SECRET`, database URL, frontend origin and optional Paystack keys.

### 3. Frontend
In another terminal:
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```
Open the Vite URL shown (normally http://localhost:5173).

### Demo accounts
After starting the backend, run:
```bash
cd backend
npm run seed
```
The seed script creates:
- admin@example.com / ChangeMe123!
- restaurant@example.com / ChangeMe123!
- customer@example.com / ChangeMe123!
- delivery@example.com / ChangeMe123!
- supplier@example.com / ChangeMe123!

Change these passwords immediately and never use demo credentials in production.

## API overview
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/menu`
- `GET /api/orders` (authenticated; scoped by role)
- `POST /api/orders` (customer)
- `PATCH /api/orders/:id/status` (authorized restaurant/delivery/admin)
- `GET /api/inventory` (restaurant/inventory/admin)
- `POST /api/inventory` (restaurant/inventory/admin)
- `POST /api/supplies/requests` (restaurant/inventory)
- `POST /api/payments/initialize` (authenticated)
- `POST /api/payments/webhook` (Paystack signature verified)

## Important production checklist
This is a working starter, not a fully audited production marketplace. Before accepting live orders:
1. Deploy behind HTTPS and use a managed PostgreSQL database with backups.
2. Set strong secrets in your hosting provider; do not commit `.env`.
3. Configure Paystack test mode, verify webhook events, then complete live-account onboarding.
4. Add operational review for restaurant/supplier verification, rider identity checks and food-safety requirements.
5. Add transactional email/SMS/push notifications, maps/routing API keys, refund workflows and customer support.
6. Add automated tests, logging/monitoring, fraud controls, privacy policy, terms, tax and local compliance review.
7. Configure delivery zones, realistic delivery estimates and service hours for Kano before expansion.
8. For multi-restaurant carts, split into separate fulfilment orders. This starter intentionally creates one restaurant per order.

## Security notes
- Passwords are hashed with bcrypt.
- JWT secrets are required; tokens are stored in browser localStorage in this starter for simplicity. For a higher-security production deployment, use secure HttpOnly cookies with CSRF protection.
- Payment secrets stay on the backend. Never collect or store card PINs, full card numbers or bank passwords.
- Admin creation is restricted to the seed process; public registration cannot self-assign privileged roles.
