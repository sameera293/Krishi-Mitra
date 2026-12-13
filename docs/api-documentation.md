# API overview

Base path `/api`; JSON request and response bodies. Authenticated calls use `Authorization: Bearer <JWT>`. Public registration creates farmer accounts only. Expert and admin accounts must be provisioned privately.

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register`, `/auth/login` | Public | Create account / issue JWT |
| GET | `/auth/me` | Any signed-in user | Current account |
| GET, PUT | `/farmers/profile` | Farmer | Read/update own farm profile |
| GET, POST | `/farmers/soil-records` | Farmer | Own soil records |
| POST | `/recommendations/predict` | Farmer | Validate, call ML, transactionally persist result and three alternatives (201) |
| GET | `/recommendations/history` | Signed-in | Own farmer history; all history for expert/admin |
| GET | `/recommendations/:id` | Signed-in | Own result; privileged roles may inspect any |
| GET | `/weather/current?lat=&lon=` | Public | Current OpenWeather provider data |
| GET | `/weather/forecast?lat=&lon=` | Public | Forecast provider data |
| GET | `/market-prices?crop=&state=&district=` | Public | Provider records with provenance |
| GET | `/guides?language=`; `/guides/:id` | Public | Knowledge content |
| GET, POST | `/expert/reviews` | Expert/admin | Pending recommendations / add advice |
| GET | `/admin/dashboard` | Admin | Database-backed role totals, recommendation totals, popular crops, and recent registrations/recommendations |
| GET | `/admin/users?q=&role=` | Admin | Search accounts by name/email; optionally filter by farmer, expert, or admin role |
| GET | `/admin/users/:id` | Admin | Safe account details and, for farmers, profile and recommendation count |
| PATCH | `/admin/users/:id` | Admin | Change role and/or active status; cannot remove the last active administrator |
| GET | `/admin/guides` | Admin | List all Knowledge Center language versions |
| POST, PUT | `/admin/guides[/:id]` | Admin | Create/update localized articles with required headings; guides are not deleted |
| GET | `/admin/system-status` | Admin | Database and ML health checks plus weather/market configuration status; never returns credentials |
| POST, PUT, DELETE | `/admin/crops[/:id]` | Admin | Crop reference data |

Validation failures return 400 with field details. Authentication returns 401, role violations 403, invalid resource UUIDs 400, missing resources 404. Weather and market providers return provenance plus live/cached/stale/unavailable status; prediction failures return 503, timeouts return 504, and malformed ML responses return 502 without saving a recommendation. `/health` is outside `/api`.
