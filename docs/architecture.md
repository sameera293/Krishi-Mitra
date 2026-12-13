# Architecture

React/Vite PWA -> REST API (Express/JWT/Zod) -> PostgreSQL and separately deployed FastAPI/scikit-learn service. API adapters isolate OpenWeatherMap and data.gov.in Agmarknet. The browser stores static assets in Cache Storage and user-local saved form/guide/weather/recommendation data in IndexedDB. Private records are filtered by authenticated user ID in SQL. Expert/admin routes use backend role middleware.

Prediction data contract is the seven standard dataset fields: N, P, K, temperature, humidity, pH and rainfall. Geographic, seasonal, irrigation and prior-crop context are stored/returned for human interpretation only. Failure of the model yields HTTP 503 rather than a substitute prediction.
