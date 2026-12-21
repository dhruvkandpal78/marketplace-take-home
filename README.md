# Catalogue & Bidding Marketplace

**Architecture planning deliverable.** This repository documents the proposed solution. A runnable app, automated test results, and a demo recording are not included at this stage.

- [Architecture and design decisions](docs/ARCHITECTURE.md)
- [Acceptance and test plan](docs/ACCEPTANCE.md)
- [Timed demo recording plan](docs/DEMO_PLAN.md)

The planned stack is Next.js, TypeScript and PostgreSQL, packaged with Docker Compose. Ollama hosts the local model for seller listing drafts and grounded buyer compatibility answers. PostgreSQL, not AI, decides bidding, settlement and stock. No external payment or production deployment is in scope.

For the **final take-home**, the remaining deliverables are the runnable application with commit history and setup instructions, database migrations and seed script, automated tests, and a real 5–8 minute recording. The optional bonuses are not claimed here.
