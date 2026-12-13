# Database schema

See `backend/migrations/001_initial.sql`. `users` owns one optional `farmer_profiles` row and many soil, weather and recommendation records. Each recommendation has ranked alternatives and may have expert reviews. Market prices and guides are shared reference data. Foreign keys cascade only for farmer-owned data; weather owner references become null when the user is removed. UUID keys, unique account email and crop/market/date uniqueness are enforced in PostgreSQL.
